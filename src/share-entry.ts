import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { createRuntimeStatusProvider } from './share-status.js'
import { startShareServer } from './share-server.js'
import { createSessionPolicyUpdater } from './session-policy.js'

function integerSetting(raw: string | undefined, fallback: number, name: string, minimum: number, maximum: number): number {
  const value = raw ?? String(fallback)
  if (!/^\d+$/.test(value)) throw new Error(`${name} must be an integer between ${String(minimum)} and ${String(maximum)}`)
  const parsed = Number(value)
  if (parsed < minimum || parsed > maximum) {
    throw new Error(`${name} must be an integer between ${String(minimum)} and ${String(maximum)}`)
  }
  return parsed
}

async function writeInfoFile(path: string, value: object): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  const temporary = `${path}.${String(process.pid)}.tmp`
  await writeFile(temporary, JSON.stringify(value), { encoding: 'utf8', mode: 0o600 })
  await rm(path, { force: true })
  await rename(temporary, path)
}

const runtimeStateFile = resolve(process.env.SHARE_RUNTIME_STATE_FILE ?? resolve('.tmp', 'ngrok-smoke', 'state.json'))
const shareInfoFile = resolve(process.env.SHARE_INFO_FILE ?? resolve('.tmp', 'ngrok-supervisor', 'share.json'))
const sessionPolicyRequestFile = resolve(process.env.SHARE_SESSION_POLICY_REQUEST_FILE
  ?? resolve('.tmp', 'ngrok-supervisor', 'session-policy.request.json'))
const preferredPort = integerSetting(process.env.SHARE_PORT, 8790, 'SHARE_PORT', 1, 65535)
const portAttempts = integerSetting(process.env.SHARE_PORT_ATTEMPTS, 20, 'SHARE_PORT_ATTEMPTS', 1, 100)
const running = await startShareServer(
  { listenHost: '127.0.0.1', preferredPort, portAttempts },
  {
    statusProvider: createRuntimeStatusProvider({ stateFile: runtimeStateFile }),
    sessionPolicyUpdater: createSessionPolicyUpdater(sessionPolicyRequestFile),
  },
)
const startedAt = new Date().toISOString()
await writeInfoFile(shareInfoFile, {
  address: running.url.origin,
  port: running.port,
  pid: process.pid,
  startTimeUtc: startedAt,
})
process.stdout.write(`${JSON.stringify({
  time: startedAt,
  level: 'info',
  event: 'share_ready',
  address: running.url.origin,
})}\n`)

let stopping = false
const stop = (): void => {
  if (stopping) return
  stopping = true
  void (async () => {
    await running.close()
    try {
      const current: unknown = JSON.parse(await readFile(shareInfoFile, 'utf8'))
      if (typeof current === 'object' && current !== null
        && (current as Record<string, unknown>).pid === process.pid) await rm(shareInfoFile, { force: true })
    } catch {
      // Missing or replaced state belongs to no process this instance may clean up.
    }
  })().then(
    () => { process.exitCode = 0 },
    () => { process.exitCode = 1 },
  )
}
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
