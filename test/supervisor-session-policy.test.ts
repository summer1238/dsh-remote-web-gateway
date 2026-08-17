import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { spawn } from 'node:child_process'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'

const tempRoots: string[] = []
const children: ChildProcessWithoutNullStreams[] = []

afterEach(async () => {
  for (const child of children.splice(0)) {
    if (child.exitCode === null) child.kill()
  }
  await Promise.all(tempRoots.splice(0).map(async root => { await rm(root, { recursive: true, force: true }) }))
})

async function waitForFile(path: string, timeoutMs: number): Promise<string> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try { return await readFile(path, 'utf8') }
    catch { await new Promise(resolveDelay => { setTimeout(resolveDelay, 100) }) }
  }
  throw new Error(`timed out waiting for ${path}`)
}

async function waitForExit(child: ChildProcessWithoutNullStreams, timeoutMs: number): Promise<number | null> {
  if (child.exitCode !== null) return child.exitCode
  return await new Promise<number | null>((resolveExit, reject) => {
    const timer = setTimeout(() => { reject(new Error('supervisor did not exit in time')) }, timeoutMs)
    child.once('exit', code => { clearTimeout(timer); resolveExit(code) })
  })
}

const fakeShareEntry = String.raw`import http from 'node:http'
import fs from 'node:fs/promises'
import path from 'node:path'
const info = process.env.SHARE_INFO_FILE
const start = Number(process.env.SHARE_PORT || '8790')
const attempts = Number(process.env.SHARE_PORT_ATTEMPTS || '20')
if (!info) throw new Error('missing info path')
const server = http.createServer((request, response) => {
  if (request.url === '/healthz') { response.writeHead(200, {'content-type':'application/json'}); response.end('{"ok":true}'); return }
  response.writeHead(404); response.end()
})
let port = 0
for (let offset = 0; offset < attempts; offset += 1) {
  const candidate = start + offset
  try {
    await new Promise((resolveListen, rejectListen) => {
      const onError = error => { server.off('listening', onListen); rejectListen(error) }
      const onListen = () => { server.off('error', onError); resolveListen() }
      server.once('error', onError); server.once('listening', onListen); server.listen(candidate, '127.0.0.1')
    })
    port = candidate; break
  } catch (error) { if (error.code !== 'EADDRINUSE') throw error }
}
if (port === 0) throw new Error('no port')
await fs.mkdir(path.dirname(info), {recursive:true})
await fs.writeFile(info, JSON.stringify({address:'http://127.0.0.1:'+port,port,pid:process.pid,startTimeUtc:new Date().toISOString()}))
const stop = () => server.close(() => process.exit(0))
process.on('SIGINT', stop); process.on('SIGTERM', stop)
setInterval(async () => { try { await fs.access(info) } catch { stop() } }, 250)
`

const statusStub = String.raw`[CmdletBinding()] param([switch]$PassThru,[switch]$AsJson,[switch]$Quiet)
$root = Split-Path -Parent $PSScriptRoot
$healthy = -not (Test-Path -LiteralPath (Join-Path $root '.tmp\fake-runtime-unhealthy'))
$value = [pscustomobject]@{ healthy = $healthy }
if ($PassThru) { $value } elseif ($AsJson) { $value | ConvertTo-Json -Compress } elseif (-not $Quiet) { $value }
`

const stopStub = String.raw`[CmdletBinding()] param()
$root = Split-Path -Parent $PSScriptRoot
New-Item -ItemType Directory -Force -Path (Join-Path $root '.tmp') | Out-Null
[IO.File]::WriteAllText((Join-Path $root '.tmp\fake-runtime-unhealthy'), '1')
`

const startStub = String.raw`[CmdletBinding()] param(
  [string]$Provider,[string]$AllowedEmail,[string]$AllowedProviderUserId,[string]$NodeExecutable,
  [string]$IdleSessionTimeout,[string]$MaxSessionDuration,[int]$UpstreamWaitSeconds
)
$root = Split-Path -Parent $PSScriptRoot
$result = [ordered]@{ provider=$Provider; hasEmail=-not [string]::IsNullOrWhiteSpace($AllowedEmail); hasUserId=-not [string]::IsNullOrWhiteSpace($AllowedProviderUserId); idleSessionTimeout=$IdleSessionTimeout; maxSessionDuration=$MaxSessionDuration; upstreamWaitSeconds=$UpstreamWaitSeconds }
[IO.File]::WriteAllText((Join-Path $root '.tmp\fake-restart.json'), ($result | ConvertTo-Json -Compress), [Text.UTF8Encoding]::new($false))
Remove-Item -LiteralPath (Join-Path $root '.tmp\fake-runtime-unhealthy') -Force -ErrorAction SilentlyContinue
`

describe.skipIf(process.platform !== 'win32')('supervisor session policy lifecycle', () => {
  it('applies a validated request, rotates the managed endpoint, and leaves DSH unmanaged', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-supervisor-policy-'))
    tempRoots.push(root)
    const scripts = join(root, 'scripts')
    const dist = join(root, 'dist')
    const privateRoot = join(root, '.private')
    const runtimeRoot = join(root, '.tmp', 'ngrok-supervisor')
    await Promise.all([mkdir(scripts, { recursive: true }), mkdir(dist, { recursive: true }), mkdir(privateRoot, { recursive: true }), mkdir(runtimeRoot, { recursive: true })])
    await copyFile(resolve('scripts', 'Watch-NgrokGateway.ps1'), join(scripts, 'Watch-NgrokGateway.ps1'))
    await copyFile(resolve('scripts', 'ProcessIdentity.ps1'), join(scripts, 'ProcessIdentity.ps1'))
    await Promise.all([
      writeFile(join(dist, 'share-entry.js'), fakeShareEntry, 'utf8'),
      writeFile(join(scripts, 'Get-NgrokGatewayStatus.ps1'), statusStub, 'utf8'),
      writeFile(join(scripts, 'Stop-NgrokSmoke.ps1'), stopStub, 'utf8'),
      writeFile(join(scripts, 'Start-NgrokSmoke.ps1'), startStub, 'utf8'),
    ])

    const configFile = join(privateRoot, 'ngrok-gateway.json')
    await writeFile(configFile, JSON.stringify({
      provider: 'github', allowedEmail: null, allowedProviderUserId: '900000001',
      nodeExecutable: process.execPath, idleSessionTimeout: '8h', maxSessionDuration: '24h',
    }), 'utf8')
    const requestFile = join(runtimeRoot, 'session-policy.request.json')
    await writeFile(requestFile, JSON.stringify({
      idleSessionTimeout: '12h', maxSessionDuration: '72h', requestedAt: new Date().toISOString(),
    }), 'utf8')
    await writeFile(join(runtimeRoot, 'supervisor.log'), 'x'.repeat(5000), 'utf8')

    const powershell = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    const child = spawn(powershell, [
      '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-File', join(scripts, 'Watch-NgrokGateway.ps1'), '-ConfigFile', configFile,
      '-PollSeconds', '5', '-RestartDelaySeconds', '1', '-MaxLogBytes', '4096',
    ], { windowsHide: true })
    children.push(child)
    let stderr = ''
    child.stderr.setEncoding('utf8'); child.stderr.on('data', chunk => { stderr += String(chunk) })

    const restartRaw = await waitForFile(join(root, '.tmp', 'fake-restart.json'), 20_000)
    const restart = JSON.parse(restartRaw) as Record<string, unknown>
    expect(restart).toMatchObject({
      provider: 'github', hasEmail: false, hasUserId: true,
      idleSessionTimeout: '12h', maxSessionDuration: '72h', upstreamWaitSeconds: 0,
    })
    const config = JSON.parse(await readFile(configFile, 'utf8')) as Record<string, unknown>
    expect(config).toMatchObject({ idleSessionTimeout: '12h', maxSessionDuration: '72h' })
    await expect(readFile(requestFile, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })

    const stopFile = join(runtimeRoot, 'stop.requested')
    await mkdir(dirname(stopFile), { recursive: true })
    await writeFile(stopFile, 'stop', 'utf8')
    await expect(waitForExit(child, 12_000)).resolves.toBe(0)
    expect(stderr).toBe('')
    const log = await readFile(join(runtimeRoot, 'supervisor.log'), 'utf8')
    expect(await readFile(join(runtimeRoot, 'supervisor.log.1'), 'utf8')).toHaveLength(5000)
    expect(log).toContain('event=session-policy-applied')
    expect(log).not.toContain('900000001')
    expect(log).not.toMatch(/authorization|cookie|bearer/i)
  }, 35_000)
})
