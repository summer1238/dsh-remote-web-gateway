/**
 * Optional GitHub Device-Flow authentication (R05, protocol re-checked R06).
 *
 * Architecture decisions (frozen):
 *   - Device Flow only: the flow itself needs NO redirect URL and NO client
 *     secret — the Quick Tunnel hostname changes every start, which classic
 *     callback OAuth cannot follow. NOTE (R06, current GitHub rules): the
 *     OAuth App's **Authorization callback URL is still REQUIRED at app
 *     creation** (Device Flow simply never uses it), and **Enable Device
 *     Flow must be explicitly turned ON** for the app; the token exchange
 *     never sends a client_secret;
 *   - one official public Client ID is embedded (Client ID is not a secret);
 *     the maintainer's official OAuth App (Enable Device Flow ON) is the
 *     default, and advanced users / forks can override with the
 *     `githubClientId` config;
 *   - scope: NONE. GitHub's device flow with an empty scope still returns
 *     the authenticated user's identity from `/user` (id + login), which is
 *     all we need. No repo/write/org/gist/workflow permissions are ever
 *     requested;
 *   - the GitHub access token exists ONLY in memory during the exchange and
 *     is discarded immediately after the identity lookup. It is never
 *     written to logs, disk, config, or browser storage;
 *   - the identity that grants access is the IMMUTABLE numeric GitHub user
 *     id (login is display-only);
 *   - every flow is short-lived (GitHub expires_in + margin), bounded
 *     (max concurrent flows + a global start rate) and cancellable, so a
 *     public attacker cannot exhaust memory or GitHub API rate by starting
 *     unlimited flows;
 *   - remote login NEVER grants management power: it only issues OUR Device
 *     Session (the same one the pairing code issues) after the identity
 *     matches an allowed id. Revocation/device management stay identical.
 */

import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { dirname } from 'node:path'

import type { GatewayLogger } from '../vendor/dsh-remote-web-gateway/dist/logger.js'
import type { PairingGithubFlowStart, PairingGithubPollResult } from '../vendor/dsh-remote-web-gateway/dist/pairing-routes.js'

export interface BoundIdentity {
  readonly githubUserId: number
  /** Display-only: never used as a security identity. */
  readonly githubLogin: string
  readonly boundAt: number
}

/**
 * The project's official public OAuth App Client ID.
 *
 * R06: the project maintainer created the official "DSH Remote Web Gateway"
 * OAuth App with **Enable Device Flow** turned ON and provided this public
 * Client ID (a Client ID is NOT a secret; we never use, generate, or ask for
 * a Client Secret). It is embedded so ordinary users can bind GitHub without
 * creating their own OAuth App. Advanced users / forks can still override it
 * via the `githubClientId` plugin config.
 *
 * Registration requirements (per current GitHub rules): the OAuth App's
 * Authorization callback URL must be filled at creation (Device Flow never
 * uses it), Enable Device Flow must be ON, and the device-flow token
 * exchange sends no client_secret.
 */
export const DEFAULT_GITHUB_CLIENT_ID: string | undefined = 'Ov23liTQU2c8uvhMHoqm'

export interface GithubAuthOptions {
  /**
   * OAuth App client id; undefined falls back to the built-in official
   * client id (also undefined until the maintainer fills it in).
   */
  readonly clientId: string | undefined
  /** Initial allow-list from config (may be empty; the bind UI adds one). */
  readonly allowedUserIds: readonly number[]
  /** Absolute state file for the bound identity (github-auth.json). */
  readonly stateFile: string
  readonly logger: GatewayLogger
  readonly now?: () => number
  readonly fetchFn?: (url: string, init?: RequestInit) => Promise<Response>
  readonly deviceCodeUrl?: string
  readonly tokenUrl?: string
  readonly apiBase?: string
  readonly maxConcurrentFlows?: number
  readonly startRateLimit?: number
  readonly flowTtlMs?: number
}

export interface GithubStatusView {
  /**
   * GitHub Device Flow is CONFIGURED: a valid Client ID exists (the embedded
   * official default, or an override). Distinct from bound / availability.
   */
  readonly configured: boolean
  /** This computer has a BOUND allowed GitHub identity. */
  readonly bound: boolean
  /**
   * Remote GitHub login (public /pair) is AVAILABLE: configured AND at least
   * one allowed identity exists (config allow-list or the bound identity).
   * A fresh install is configured but NOT available until an identity is
   * bound — the DSH settings must show 未绑定 + [绑定 GitHub], never
   * "waiting for a Client ID".
   */
  readonly remoteLoginAvailable: boolean
  readonly githubUserId?: number
  readonly githubLogin?: string
  readonly boundAt?: number
}

export interface GithubFlowView {
  readonly flowId: string
  readonly verificationUri: string
  readonly userCode: string
  readonly expiresAt: number
  readonly intervalMs: number
}

export type GithubPollResult =
  | { readonly status: 'pending'; readonly intervalMs: number }
  | { readonly status: 'slow_down'; readonly intervalMs: number }
  | { readonly status: 'ready'; readonly githubUserId: number; readonly login: string }
  | { readonly status: 'denied' | 'expired' | 'not-found' | 'wrong-user' }

export interface GithubAuthService {
  readonly enabled: boolean
  status(): Promise<GithubStatusView>
  /** Host-side bind flow (DSH Settings). */
  bindStart(): Promise<GithubFlowView | 'rate-limited' | 'busy' | 'disabled' | 'unavailable'>
  bindPoll(flowId: string): Promise<GithubPollResult>
  /** Remote login flow (public /pair page) — identity must be allowed. */
  remoteStart(): Promise<PairingGithubFlowStart | 'rate-limited' | 'busy' | 'disabled' | 'unavailable'>
  remotePoll(flowId: string): Promise<PairingGithubPollResult>
  cancel(flowId: string): Promise<boolean>
  unbind(): Promise<boolean>
  /** Whether remote login can be offered at all. */
  readonly remoteEnabled: boolean
}

interface FlowRecord {
  readonly kind: 'bind' | 'login'
  deviceCode: string
  userCode: string
  verificationUri: string
  expiresAt: number
  intervalMs: number
  /** Earliest timestamp the token endpoint may be polled again. */
  nextPollAt: number
}

const DEVICE_CODE_URL = 'https://github.com/login/device/code'
const TOKEN_URL = 'https://github.com/login/oauth/access_token'
const API_BASE = 'https://api.github.com'

export function createGithubAuthService(options: GithubAuthOptions): GithubAuthService {
  const now = options.now ?? (() => Date.now())
  const fetchFn = options.fetchFn ?? ((url: string, init?: RequestInit) => fetch(url, init))
  const maxConcurrentFlows = options.maxConcurrentFlows ?? 4
  const startRateLimit = options.startRateLimit ?? 5
  const flowTtlMs = options.flowTtlMs ?? 15 * 60_000
  const deviceCodeUrl = options.deviceCodeUrl ?? DEVICE_CODE_URL
  const tokenUrl = options.tokenUrl ?? TOKEN_URL
  const apiBase = options.apiBase ?? API_BASE

  const enabled = (options.clientId ?? DEFAULT_GITHUB_CLIENT_ID) !== undefined
    && (options.clientId ?? DEFAULT_GITHUB_CLIENT_ID)!.trim() !== ''

  const flows = new Map<string, FlowRecord>()
  const startTimestamps: number[] = [] // rolling window for the global start rate

  let boundIdentity: BoundIdentity | undefined
  let boundLoaded = false

  function allowedIds(): ReadonlySet<number> {
    const ids = new Set<number>(options.allowedUserIds)
    if (boundIdentity !== undefined) ids.add(boundIdentity.githubUserId)
    return ids
  }

  async function loadBound(): Promise<void> {
    if (boundLoaded) return
    boundLoaded = true
    try {
      const raw = (await readFile(options.stateFile, 'utf8')).replace(/^\uFEFF/, '')
      const parsed = JSON.parse(raw) as Partial<BoundIdentity>
      if (
        typeof parsed.githubUserId === 'number' && Number.isInteger(parsed.githubUserId)
        && typeof parsed.githubLogin === 'string'
        && typeof parsed.boundAt === 'number'
      ) {
        boundIdentity = { githubUserId: parsed.githubUserId, githubLogin: parsed.githubLogin, boundAt: parsed.boundAt }
      }
    } catch {
      boundIdentity = undefined
    }
  }

  async function persistBound(identity: BoundIdentity): Promise<void> {
    await mkdir(dirname(options.stateFile), { recursive: true })
    const temporary = `${options.stateFile}.${String(process.pid)}.tmp`
    await writeFile(temporary, JSON.stringify(identity), 'utf8')
    await rename(temporary, options.stateFile)
    boundIdentity = identity
  }

  function pruneExpired(): void {
    const cutoff = now()
    for (const [flowId, flow] of flows) {
      if (flow.expiresAt <= cutoff) flows.delete(flowId)
    }
    while (startTimestamps.length > 0 && startTimestamps[0]! <= cutoff - 60_000) startTimestamps.shift()
  }

  function rateLimited(): boolean {
    pruneExpired()
    if (startTimestamps.length >= startRateLimit) return true
    startTimestamps.push(now())
    return false
  }

  function allocate(kind: 'bind' | 'login'): { flowId: string } | 'busy' | 'rate-limited' | 'disabled' {
    if (!enabled) return 'disabled'
    if (rateLimited()) return 'rate-limited'
    pruneExpired()
    if (flows.size >= maxConcurrentFlows) return 'busy'
    const flowId = randomBytes(18).toString('base64url')
    flows.set(flowId, {
      kind,
      deviceCode: '',
      userCode: '',
      verificationUri: '',
      expiresAt: 0,
      intervalMs: 5,
      nextPollAt: 0,
    })
    return { flowId }
  }

  async function startDeviceCode(flowId: string): Promise<GithubFlowView | 'network' | 'unavailable'> {
    const flow = flows.get(flowId)
    if (flow === undefined) return 'unavailable'
    const params = new URLSearchParams()
    params.set('client_id', (options.clientId ?? DEFAULT_GITHUB_CLIENT_ID)!.trim())
    params.set('scope', '') // minimal: identity only, no extra permissions
    try {
      const response = await fetchFn(deviceCodeUrl, {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
        signal: AbortSignal.timeout(30_000),
      })
      if (!response.ok) return 'unavailable'
      const body = (await response.json()) as {
        device_code?: unknown
        user_code?: unknown
        verification_uri?: unknown
        expires_in?: unknown
        interval?: unknown
        error?: unknown
      }
      if (
        typeof body.device_code !== 'string' || typeof body.user_code !== 'string'
        || typeof body.verification_uri !== 'string'
      ) {
        options.logger.warn({ event: 'github_device_code_invalid' })
        return 'unavailable'
      }
      const expiresInSeconds = typeof body.expires_in === 'number' ? body.expires_in : 900
      const intervalSeconds = typeof body.interval === 'number' && body.interval > 0 ? body.interval : 5
      flow.deviceCode = body.device_code
      flow.userCode = body.user_code
      flow.verificationUri = body.verification_uri
      // Cap the flow lifetime at BOTH GitHub's expiry and our own ceiling.
      const ttlSeconds = Math.min(Math.floor(flowTtlMs / 1000), 900)
      flow.expiresAt = now() + Math.min(expiresInSeconds, ttlSeconds) * 1000 + 30_000
      flow.intervalMs = intervalSeconds
      flow.nextPollAt = now() + intervalSeconds * 1000
      return {
        flowId,
        verificationUri: flow.verificationUri,
        userCode: flow.userCode,
        expiresAt: flow.expiresAt,
        intervalMs: flow.intervalMs,
      }
    } catch {
      options.logger.warn({ event: 'github_device_code_network' })
      flows.delete(flowId)
      return 'network'
    }
  }

  /**
   * Poll the token endpoint. On success the temporary access token is used
   * for ONE identity lookup and then immediately discarded (it is held only
   * in this function's locals — never logged, never persisted).
   */
  async function pollFlow(flowId: string): Promise<GithubPollResult> {
    const flow = flows.get(flowId)
    if (flow === undefined || flow.expiresAt <= now()) {
      flows.delete(flowId)
      return { status: 'not-found' }
    }
    if (now() < flow.nextPollAt) {
      return { status: 'pending', intervalMs: Math.max(1, Math.ceil((flow.nextPollAt - now()) / 1000)) }
    }
    const params = new URLSearchParams()
    params.set('client_id', (options.clientId ?? DEFAULT_GITHUB_CLIENT_ID)!.trim())
    params.set('device_code', flow.deviceCode)
    params.set('grant_type', 'urn:ietf:params:oauth:grant-type:device_code')
    let response: Response
    try {
      response = await fetchFn(tokenUrl, {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
        signal: AbortSignal.timeout(30_000),
      })
    } catch {
      options.logger.warn({ event: 'github_token_network' })
      return { status: 'pending', intervalMs: flow.intervalMs }
    }
    if (!response.ok && response.status !== 200) {
      // HTTP-level refusal (e.g. rate limited): back off, stay pending.
      return { status: 'slow_down', intervalMs: Math.min(flow.intervalMs + 5, 60) }
    }
    const body = (await response.json()) as Record<string, unknown>
    const error = typeof body.error === 'string' ? body.error : undefined
    if (error === 'authorization_pending') {
      flow.nextPollAt = now() + flow.intervalMs * 1000
      return { status: 'pending', intervalMs: flow.intervalMs }
    }
    if (error === 'slow_down') {
      flow.intervalMs = Math.min(flow.intervalMs + 5, 60)
      flow.nextPollAt = now() + flow.intervalMs * 1000
      return { status: 'slow_down', intervalMs: flow.intervalMs }
    }
    if (error === 'access_denied') {
      flows.delete(flowId)
      return { status: 'denied' }
    }
    // Terminal protocol errors per the official Device Flow spec: the flow
    // can never succeed, so stop polling instead of looping. A disabled
    // Device Flow (device_flow_disabled) surfaces as expired so the UI shows
    // a retryable message (and the logs carry the stable event).
    if (
      error === 'expired_token' || error === 'unsupported_grant_type'
      || error === 'incorrect_client_credentials' || error === 'incorrect_device_code'
      || error === 'device_flow_disabled'
    ) {
      if (error === 'device_flow_disabled') {
        options.logger.warn({ event: 'github_device_flow_disabled' })
      }
      flows.delete(flowId)
      return { status: 'expired' }
    }
    if (error !== undefined) {
      // Unknown protocol error: treat as pending with backoff, never hammer.
      flow.nextPollAt = now() + flow.intervalMs * 1000
      return { status: 'pending', intervalMs: flow.intervalMs }
    }
    const accessToken = typeof body.access_token === 'string' ? body.access_token : undefined
    if (accessToken === undefined || accessToken === '') {
      flows.delete(flowId)
      return { status: 'expired' }
    }

    // Identity lookup with the TEMPORARY token — the only use of it.
    let identity: { id?: unknown; login?: unknown }
    try {
      const userResponse = await fetchFn(`${apiBase}/user`, {
        headers: { authorization: `Bearer ${accessToken}`, accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(30_000),
      })
      if (!userResponse.ok) {
        flows.delete(flowId)
        return { status: 'expired' }
      }
      identity = (await userResponse.json()) as { id?: unknown; login?: unknown }
    } catch {
      flows.delete(flowId)
      return { status: 'expired' }
    }
    // accessToken is intentionally NOT stored anywhere: it leaves scope here.
    if (typeof identity.id !== 'number' || !Number.isInteger(identity.id) || typeof identity.login !== 'string') {
      flows.delete(flowId)
      return { status: 'expired' }
    }
    const githubUserId = identity.id
    const login = identity.login

    if (flow.kind === 'bind') {
      // Binding: this identity becomes the bound (allowed) account.
      try {
        await persistBound({ githubUserId, githubLogin: login, boundAt: now() })
      } catch {
        options.logger.warn({ event: 'github_bind_persist_failed' })
        flows.delete(flowId)
        return { status: 'expired' }
      }
      flows.delete(flowId)
      options.logger.info({ event: 'github_bind_succeeded' })
      return { status: 'ready', githubUserId, login }
    }

    // Login: only an ALLOWED identity gets a session.
    flows.delete(flowId)
    if (!allowedIds().has(githubUserId)) {
      options.logger.warn({ event: 'github_login_wrong_user' })
      return { status: 'wrong-user' }
    }
    return { status: 'ready', githubUserId, login }
  }

  const service: GithubAuthService = {
    get enabled() { return enabled },
    // Remote login is offerable when the feature is enabled AND at least one
    // identity is allowed — either from the config allow-list or from the
    // bound identity (real-device E2E caught this: the bound identity was
    // previously not counted, so /pair never rendered the GitHub button).
    get remoteEnabled() { return enabled && (options.allowedUserIds.length > 0 || boundIdentity !== undefined) },

    async status(): Promise<GithubStatusView> {
      await loadBound()
      return {
        configured: enabled,
        bound: boundIdentity !== undefined,
        remoteLoginAvailable: service.remoteEnabled,
        ...(boundIdentity === undefined ? {} : {
          githubUserId: boundIdentity.githubUserId,
          githubLogin: boundIdentity.githubLogin,
          boundAt: boundIdentity.boundAt,
        }),
      }
    },

    async bindStart(): Promise<GithubFlowView | 'rate-limited' | 'busy' | 'disabled' | 'unavailable'> {
      if (!enabled) return 'disabled'
      const allocated = allocate('bind')
      if (allocated === 'busy' || allocated === 'rate-limited' || allocated === 'disabled') return allocated
      const view = await startDeviceCode(allocated.flowId)
      if (view === 'network' || view === 'unavailable') {
        flows.delete(allocated.flowId)
        return 'unavailable'
      }
      return view
    },

    async bindPoll(flowId: string): Promise<GithubPollResult> {
      const result = await pollFlow(flowId)
      return result
    },

    async remoteStart(): Promise<PairingGithubFlowStart | 'rate-limited' | 'busy' | 'disabled' | 'unavailable'> {
      if (!service.remoteEnabled) return 'disabled'
      const allocated = allocate('login')
      if (allocated === 'busy' || allocated === 'rate-limited' || allocated === 'disabled') return allocated
      const view = await startDeviceCode(allocated.flowId)
      if (view === 'network' || view === 'unavailable') {
        flows.delete(allocated.flowId)
        return 'unavailable'
      }
      return view
    },

    async remotePoll(flowId: string): Promise<PairingGithubPollResult> {
      const result = await pollFlow(flowId)
      switch (result.status) {
        case 'ready':
          return { status: 'ready', ...(result.login === undefined ? {} : { login: result.login }) }
        case 'pending':
          return { status: 'pending', intervalMs: result.intervalMs }
        case 'slow_down':
          return { status: 'slow_down', intervalMs: result.intervalMs }
        case 'denied':
        case 'expired':
        case 'not-found':
        case 'wrong-user':
          return { status: result.status }
      }
    },

    async cancel(flowId: string): Promise<boolean> {
      return flows.delete(flowId)
    },

    async unbind(): Promise<boolean> {
      try {
        await rm(options.stateFile, { force: true })
        boundIdentity = undefined
        return true
      } catch {
        return false
      }
    },
  }
  // Eagerly load the bound identity so remoteEnabled/status are correct for
  // the first RPC without waiting for a lazy load.
  void loadBound()
  return service
}
