import { readFile } from 'node:fs/promises'

export type ShareRuntimeState = 'ready' | 'waiting-dsh' | 'degraded' | 'stopped'
export type ShareProvider = 'github' | 'microsoft'

export interface ShareStatus {
  readonly state: ShareRuntimeState
  readonly ready: boolean
  readonly dshReady: boolean
  readonly gatewayReady: boolean
  readonly ngrokApiReady: boolean
  readonly tunnelPublished: boolean
  readonly message: string
  readonly updatedAt: string
  readonly publicOrigin?: string
  readonly provider?: ShareProvider
  readonly idleSessionTimeout?: string
  readonly maxSessionDuration?: string
}

interface RuntimeStateFile {
  readonly publicOrigin: string
  readonly provider?: ShareProvider
  readonly gatewayPort: number
  readonly healthPort: number
  readonly ngrokApiPort: number
  readonly idleSessionTimeout?: string
  readonly maxSessionDuration?: string
}

interface RuntimeStateResult {
  readonly state?: RuntimeStateFile
  readonly malformed: boolean
}

interface NgrokTunnel {
  readonly public_url?: unknown
}

export interface RuntimeStatusProviderOptions {
  readonly stateFile: string
  readonly dshUrl?: URL
  readonly defaultGatewayPort?: number
  readonly defaultHealthPort?: number
  readonly defaultNgrokApiPort?: number
  readonly timeoutMs?: number
  readonly now?: () => Date
}

export type ShareStatusProvider = () => Promise<ShareStatus>

function safePublicOrigin(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' || url.username !== '' || url.password !== ''
      || url.pathname !== '/' || url.search !== '' || url.hash !== '') return undefined
    return url.origin
  } catch {
    return undefined
  }
}

function safeProvider(raw: unknown): ShareProvider | undefined {
  return raw === 'github' || raw === 'microsoft' ? raw : undefined
}

function safePort(raw: unknown, fallback: number): number | undefined {
  if (raw === undefined) return fallback
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 1 || raw > 65535) return undefined
  return raw
}

function safeDuration(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || !/^[1-9][0-9]*[smhd]$/.test(raw)) return undefined
  return raw
}

async function readRuntimeState(
  stateFile: string,
  defaults: Pick<RuntimeStateFile, 'gatewayPort' | 'healthPort' | 'ngrokApiPort'>,
): Promise<RuntimeStateResult> {
  let raw: string
  try {
    raw = await readFile(stateFile, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { malformed: false }
    return { malformed: true }
  }

  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return { malformed: true }
    const record = parsed as Record<string, unknown>
    const publicOrigin = safePublicOrigin(record.publicOrigin)
    const gatewayPort = safePort(record.gatewayPort, defaults.gatewayPort)
    const healthPort = safePort(record.healthPort, defaults.healthPort)
    const ngrokApiPort = safePort(record.ngrokApiPort, defaults.ngrokApiPort)
    if (publicOrigin === undefined || gatewayPort === undefined || healthPort === undefined || ngrokApiPort === undefined) {
      return { malformed: true }
    }
    const provider = safeProvider(record.provider)
    const idleSessionTimeout = safeDuration(record.idleSessionTimeout)
    const maxSessionDuration = safeDuration(record.maxSessionDuration)
    return {
      malformed: false,
      state: {
        publicOrigin,
        gatewayPort,
        healthPort,
        ngrokApiPort,
        ...(provider === undefined ? {} : { provider }),
        ...(idleSessionTimeout === undefined ? {} : { idleSessionTimeout }),
        ...(maxSessionDuration === undefined ? {} : { maxSessionDuration }),
      },
    }
  } catch {
    return { malformed: true }
  }
}

async function probe(url: URL, timeoutMs: number, minimum: number, maximum: number): Promise<boolean> {
  try {
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) })
    await response.body?.cancel()
    return response.status >= minimum && response.status <= maximum
  } catch {
    return false
  }
}

async function publishedOrigins(url: URL, timeoutMs: number): Promise<ReadonlySet<string> | undefined> {
  try {
    const response = await fetch(url, {
      headers: { accept: 'application/json' },
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!response.ok) {
      await response.body?.cancel()
      return undefined
    }
    const contentLength = Number(response.headers.get('content-length') ?? '0')
    if (Number.isFinite(contentLength) && contentLength > 1024 * 1024) {
      await response.body?.cancel()
      return undefined
    }
    const parsed: unknown = await response.json()
    if (typeof parsed !== 'object' || parsed === null) return undefined
    const tunnels = (parsed as Record<string, unknown>).tunnels
    if (!Array.isArray(tunnels)) return undefined
    const origins = new Set<string>()
    for (const tunnel of tunnels as NgrokTunnel[]) {
      const origin = safePublicOrigin(tunnel.public_url)
      if (origin !== undefined) origins.add(origin)
    }
    return origins
  } catch {
    return undefined
  }
}

function messageFor(
  state: ShareRuntimeState,
  checks: Pick<ShareStatus, 'gatewayReady' | 'ngrokApiReady' | 'tunnelPublished'>,
): string {
  if (state === 'ready') return '远程入口已就绪，可以用手机扫码登录。'
  if (state === 'waiting-dsh') return '正在等待电脑端 DSH；请运行 pnpm dsh web，并保持该终端开启（可最小化，勿关闭或按 Ctrl+C）。'
  if (state === 'stopped') return '远程入口尚未启动，请按本页引导完成首次配置。'
  if (!checks.gatewayReady) return '回环网关尚未就绪，监督器将尝试恢复。'
  if (!checks.ngrokApiReady) return 'ngrok 本地代理尚未就绪，请检查网络、账号配置或限额。'
  if (!checks.tunnelPublished) return '当前 HTTPS 地址未被 ngrok 发布，监督器将尝试恢复。'
  return '远程入口暂时不可用，请查看本页自检结果。'
}

export function createRuntimeStatusProvider(options: RuntimeStatusProviderOptions): ShareStatusProvider {
  const dshUrl = options.dshUrl ?? new URL('http://127.0.0.1:3080/')
  const defaults = {
    gatewayPort: options.defaultGatewayPort ?? 8787,
    healthPort: options.defaultHealthPort ?? 8788,
    ngrokApiPort: options.defaultNgrokApiPort ?? 4040,
  }
  const timeoutMs = options.timeoutMs ?? 1500
  const now = options.now ?? (() => new Date())

  return async () => {
    const [runtime, dshReady] = await Promise.all([
      readRuntimeState(options.stateFile, defaults),
      probe(dshUrl, timeoutMs, 200, 499),
    ])
    const ports = runtime.state ?? defaults
    const [gatewayReady, origins] = await Promise.all([
      probe(new URL(`http://127.0.0.1:${String(ports.healthPort)}/healthz`), timeoutMs, 200, 200),
      publishedOrigins(new URL(`http://127.0.0.1:${String(ports.ngrokApiPort)}/api/tunnels`), timeoutMs),
    ])
    const ngrokApiReady = origins !== undefined
    const tunnelPublished = runtime.state !== undefined && origins?.has(runtime.state.publicOrigin) === true

    let state: ShareRuntimeState
    if (runtime.state === undefined && !runtime.malformed) state = 'stopped'
    else if (!dshReady) state = 'waiting-dsh'
    else if (!runtime.malformed && gatewayReady && tunnelPublished) state = 'ready'
    else state = 'degraded'

    const base = {
      state,
      ready: state === 'ready',
      dshReady,
      gatewayReady,
      ngrokApiReady,
      tunnelPublished,
      message: messageFor(state, { gatewayReady, ngrokApiReady, tunnelPublished }),
      updatedAt: now().toISOString(),
    }
    if (!tunnelPublished || runtime.state === undefined) return base
    return {
      ...base,
      publicOrigin: runtime.state.publicOrigin,
      ...(runtime.state.provider === undefined ? {} : { provider: runtime.state.provider }),
      ...(runtime.state.idleSessionTimeout === undefined ? {} : { idleSessionTimeout: runtime.state.idleSessionTimeout }),
      ...(runtime.state.maxSessionDuration === undefined ? {} : { maxSessionDuration: runtime.state.maxSessionDuration }),
    }
  }
}
