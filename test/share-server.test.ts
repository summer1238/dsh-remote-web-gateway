import { createServer, request } from 'node:http'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { startShareServer } from '../src/share-server.js'
import type { RunningShareServer } from '../src/share-server.js'
import type { ShareStatus } from '../src/share-status.js'
import { close, listen } from './helpers.js'

const running: RunningShareServer[] = []
const blockers: ReturnType<typeof createServer>[] = []

afterEach(async () => {
  await Promise.all(running.splice(0).map(async server => { await server.close() }))
  await Promise.all(blockers.splice(0).map(async server => { await close(server) }))
})

const readyStatus: ShareStatus = {
  state: 'ready', ready: true, dshReady: true, gatewayReady: true,
  ngrokApiReady: true, tunnelPublished: true,
  publicOrigin: 'https://example.ngrok-free.dev', provider: 'github',
  idleSessionTimeout: '8h', maxSessionDuration: '24h',
  message: 'ready', updatedAt: '2026-08-17T00:00:00.000Z',
}

async function requestWithHost(port: number, host: string): Promise<number> {
  return await new Promise<number>((resolve, reject) => {
    const outgoing = request({ hostname: '127.0.0.1', port, path: '/', headers: { host } }, response => {
      response.resume(); response.once('end', () => { resolve(response.statusCode ?? 0) })
    })
    outgoing.once('error', reject); outgoing.end()
  })
}

describe('unified loopback setup and share server', () => {
  it('serves setup, status and sharing on one hardened page', async () => {
    const instance = await startShareServer(
      { listenHost: '127.0.0.1', preferredPort: 0, portAttempts: 1 },
      { statusProvider: async () => readyStatus },
    )
    running.push(instance)
    const response = await fetch(instance.url)
    const body = await response.text()

    expect(response.status).toBe(200)
    expect(response.headers.get('content-security-policy')).toContain("default-src 'none'")
    expect(response.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
    expect(response.headers.get('x-frame-options')).toBe('DENY')
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(body).toContain('设置、状态与手机分享')
    expect(body).toContain('本机自检与首次设置')
    expect(body).toContain('pnpm dsh web')
    expect(body).toContain('终端可以最小化，但不要关闭或按')
    expect(body).toContain('关闭 IDE 也可能结束 DSH')
    expect(body).toContain('手机扫码访问')
    expect(body).toContain('会话安全')
    expect(body).toContain('最长 7 天')
    expect(body).toContain('在哪里找到 ngrok Authtoken')
    expect(body).toContain('日常管理与安全退出')
    expect(body).toContain('Setup PowerShell 和本引导页都可以关闭')
    expect(body).toContain('日常只运行“打开分享页”')
    expect(body).toContain('只有承载 <code>pnpm dsh web</code> 的 DSH 终端必须保持运行')
    expect(body).toContain('@media(max-width:960px){.lead{white-space:normal}}')
    expect(body).toContain('.lead{color:#aebbd0;line-height:1.7;max-width:none;margin:14px 0 0;white-space:nowrap}')
    expect(body).toContain('.\\scripts\\Open-NgrokGatewayPage.ps1')
    expect(body).toContain('.\\scripts\\Setup-NgrokGateway.ps1 -ForceReconfigure')
    expect(body).toContain('.\\scripts\\Stop-NgrokGateway.ps1')
    expect(body).toContain('.\\scripts\\Uninstall-NgrokGatewayAutostart.ps1 -StopRuntime')
    expect(body).toContain('分享页恢复后新策略即已生效')
    expect(body).toContain('不会停止、重启或修改 DSH')
    expect(body).not.toContain('example.ngrok-free.dev')

    const guide = await fetch(new URL('/assets/ngrok-authtoken-guide.png', instance.url))
    expect(guide.status).toBe(200)
    expect(guide.headers.get('content-type')).toBe('image/png')
    expect((await guide.arrayBuffer()).byteLength).toBeGreaterThan(100_000)
  })

  it('automatically selects the next loopback port when the preferred port is occupied', async () => {
    const blocker = createServer((_request, response) => { response.end() })
    blockers.push(blocker)
    const occupiedPort = await listen(blocker)
    const instance = await startShareServer(
      { listenHost: '127.0.0.1', preferredPort: occupiedPort, portAttempts: 2 },
      { statusProvider: async () => readyStatus },
    )
    running.push(instance)

    expect(instance.port).toBe(occupiedPort + 1)
    await expect(fetch(instance.url).then(response => response.status)).resolves.toBe(200)
  })

  it('returns only the sanitized status model', async () => {
    const instance = await startShareServer(
      { listenHost: '127.0.0.1', preferredPort: 0, portAttempts: 1 },
      { statusProvider: async () => readyStatus },
    )
    running.push(instance)
    const response = await fetch(new URL('/api/status', instance.url))
    await expect(response.json()).resolves.toEqual(readyStatus)
  })

  it('requires same-origin JSON and an unpredictable token for session policy changes', async () => {
    const sessionPolicyUpdater = vi.fn(async () => {})
    const instance = await startShareServer(
      { listenHost: '127.0.0.1', preferredPort: 0, portAttempts: 1 },
      { statusProvider: async () => readyStatus, sessionPolicyUpdater },
    )
    running.push(instance)

    const tokenResponse = await fetch(new URL('/api/session-policy-token', instance.url))
    const tokenBody = await tokenResponse.json() as { token: string }
    expect(tokenResponse.status).toBe(200)
    expect(tokenBody.token).toMatch(/^[A-Za-z0-9_-]{40,}$/)

    const forbidden = await fetch(new URL('/api/session-policy', instance.url), {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ idleHours: 8, maxHours: 48 }),
    })
    expect(forbidden.status).toBe(403)
    expect(sessionPolicyUpdater).not.toHaveBeenCalled()

    const accepted = await fetch(new URL('/api/session-policy', instance.url), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: instance.url.origin,
        'sec-fetch-site': 'same-origin',
        'x-dsh-csrf-token': tokenBody.token,
      },
      body: JSON.stringify({ idleHours: 8, maxHours: 48 }),
    })
    expect(accepted.status).toBe(202)
    expect(sessionPolicyUpdater).toHaveBeenCalledOnce()
    expect(sessionPolicyUpdater).toHaveBeenCalledWith({ idleHours: 8, maxHours: 48 })

    const invalid = await fetch(new URL('/api/session-policy', instance.url), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: instance.url.origin,
        'sec-fetch-site': 'same-origin',
        'x-dsh-csrf-token': tokenBody.token,
      },
      body: JSON.stringify({ idleHours: 8, maxHours: 169 }),
    })
    expect(invalid.status).toBe(400)
    expect(sessionPolicyUpdater).toHaveBeenCalledOnce()
  })

  it('passes exactly the current HTTPS origin to the local QR renderer', async () => {
    const renderQr = vi.fn(async () => '<svg xmlns="http://www.w3.org/2000/svg"></svg>')
    const instance = await startShareServer(
      { listenHost: '127.0.0.1', preferredPort: 0, portAttempts: 1 },
      { statusProvider: async () => readyStatus, renderQr },
    )
    running.push(instance)
    const response = await fetch(new URL('/qr.svg', instance.url))

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('image/svg+xml')
    expect(renderQr).toHaveBeenCalledOnce()
    expect(renderQr).toHaveBeenCalledWith('https://example.ngrok-free.dev')
  })

  it('withholds the QR code until the full runtime is ready', async () => {
    const renderQr = vi.fn(async () => '<svg></svg>')
    const instance = await startShareServer(
      { listenHost: '127.0.0.1', preferredPort: 0, portAttempts: 1 },
      { statusProvider: async () => ({ ...readyStatus, ready: false, state: 'degraded' }), renderQr },
    )
    running.push(instance)
    const response = await fetch(new URL('/qr.svg', instance.url))

    expect(response.status).toBe(503)
    expect(renderQr).not.toHaveBeenCalled()
  })

  it('rejects DNS rebinding hosts, state-changing methods and unsafe SVG', async () => {
    const instance = await startShareServer(
      { listenHost: '127.0.0.1', preferredPort: 0, portAttempts: 1 },
      { statusProvider: async () => readyStatus, renderQr: async () => '<svg><script>alert(1)</script></svg>' },
    )
    running.push(instance)

    await expect(requestWithHost(instance.port, 'attacker.example')).resolves.toBe(421)
    const post = await fetch(instance.url, { method: 'POST' })
    expect(post.status).toBe(405)
    expect(post.headers.get('allow')).toBe('GET, HEAD')
    await expect(fetch(new URL('/qr.svg', instance.url)).then(response => response.status)).resolves.toBe(500)
  })
})
