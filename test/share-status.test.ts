import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createRuntimeStatusProvider } from '../src/share-status.js'
import { close, listen } from './helpers.js'

const servers: ReturnType<typeof createServer>[] = []
const tempRoots: string[] = []

afterEach(async () => {
  await Promise.all(servers.splice(0).map(async server => { await close(server) }))
  await Promise.all(tempRoots.splice(0).map(async root => { await rm(root, { recursive: true, force: true }) }))
})

async function fakeServer(status: number, body = ''): Promise<{ url: URL, port: number }> {
  const server = createServer((_request, response) => {
    response.writeHead(status, { 'content-type': 'application/json' })
    response.end(body)
  })
  servers.push(server)
  const port = await listen(server)
  return { url: new URL(`http://127.0.0.1:${String(port)}/`), port }
}

describe('runtime share status', () => {
  it('reports stopped without exposing an address when no state exists', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-share-status-'))
    tempRoots.push(root)
    const dsh = await fakeServer(200)
    const gateway = await fakeServer(200)
    const ngrok = await fakeServer(200, '{"tunnels":[]}')
    const provider = createRuntimeStatusProvider({
      stateFile: join(root, 'missing.json'),
      dshUrl: dsh.url,
      defaultHealthPort: gateway.port,
      defaultNgrokApiPort: ngrok.port,
      now: () => new Date('2026-08-17T00:00:00.000Z'),
    })

    await expect(provider()).resolves.toEqual({
      state: 'stopped', ready: false, dshReady: true, gatewayReady: true,
      ngrokApiReady: true, tunnelPublished: false,
      message: '远程入口尚未启动，请按本页引导完成首次配置。',
      updatedAt: '2026-08-17T00:00:00.000Z',
    })
  })

  it('exposes only a currently published HTTPS origin and the provider', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-share-status-'))
    tempRoots.push(root)
    const dsh = await fakeServer(200)
    const gateway = await fakeServer(200)
    const ngrok = await fakeServer(200, JSON.stringify({
      tunnels: [{ public_url: 'https://example.ngrok-free.dev' }],
    }))
    const stateFile = join(root, 'state.json')
    await writeFile(stateFile, JSON.stringify({
      publicOrigin: 'https://example.ngrok-free.dev', provider: 'github',
      gatewayPort: gateway.port, healthPort: gateway.port, ngrokApiPort: ngrok.port,
      idleSessionTimeout: '8h', maxSessionDuration: '48h',
      allowedEmail: 'must-not-be-read@example.com', relayToken: 'must-not-be-read',
    }))
    const provider = createRuntimeStatusProvider({
      stateFile, dshUrl: dsh.url, now: () => new Date('2026-08-17T00:00:00.000Z'),
    })

    const status = await provider()
    expect(status).toEqual({
      state: 'ready', ready: true, dshReady: true, gatewayReady: true,
      ngrokApiReady: true, tunnelPublished: true,
      message: '远程入口已就绪，可以用手机扫码登录。',
      updatedAt: '2026-08-17T00:00:00.000Z',
      publicOrigin: 'https://example.ngrok-free.dev', provider: 'github',
      idleSessionTimeout: '8h', maxSessionDuration: '48h',
    })
    expect(JSON.stringify(status)).not.toContain('must-not-be-read')
  })

  it('does not expose an invalid or stale address', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-share-status-'))
    tempRoots.push(root)
    const dsh = await fakeServer(200)
    const gateway = await fakeServer(200)
    const ngrok = await fakeServer(200, '{"tunnels":[]}')
    const stateFile = join(root, 'state.json')
    await writeFile(stateFile, JSON.stringify({
      publicOrigin: 'https://example.com/path', provider: 'github',
      gatewayPort: gateway.port, healthPort: gateway.port, ngrokApiPort: ngrok.port,
    }))
    const provider = createRuntimeStatusProvider({ stateFile, dshUrl: dsh.url })

    const status = await provider()
    expect(status.state).toBe('degraded')
    expect(status).not.toHaveProperty('publicOrigin')
    expect(status.tunnelPublished).toBe(false)
  })

  it('reports waiting for DSH without marking a published tunnel ready', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-share-status-'))
    tempRoots.push(root)
    const dsh = await fakeServer(503)
    const gateway = await fakeServer(200)
    const ngrok = await fakeServer(200, JSON.stringify({
      tunnels: [{ public_url: 'https://example.ngrok-free.dev' }],
    }))
    const stateFile = join(root, 'state.json')
    await writeFile(stateFile, JSON.stringify({
      publicOrigin: 'https://example.ngrok-free.dev',
      gatewayPort: gateway.port, healthPort: gateway.port, ngrokApiPort: ngrok.port,
    }))
    const provider = createRuntimeStatusProvider({ stateFile, dshUrl: dsh.url })

    const status = await provider()
    expect(status.state).toBe('waiting-dsh')
    expect(status.ready).toBe(false)
    expect(status.message).toContain('pnpm dsh web')
    expect(status.message).toContain('勿关闭或按 Ctrl+C')
    expect(status).toHaveProperty('publicOrigin', 'https://example.ngrok-free.dev')
  })
})
