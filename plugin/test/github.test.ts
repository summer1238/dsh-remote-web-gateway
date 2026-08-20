/**
 * GitHub Device-Flow service tests (R05): issue/poll states (pending,
 * slow_down, denied, expired), identity binding, wrong-user rejection,
 * bounds (max concurrent flows + start rate + TTL), and the token
 * never-persisted / never-logged invariant.
 */

import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { createGithubAuthService, type GithubAuthService } from '../src/github.js'

const silentLogger = { info: () => {}, warn: () => {} }

interface TokenStep {
  error?: string
  access_token?: string
  token_type?: string
}

function fakeGithub(options: {
  readonly user?: { id: number; login: string }
  readonly tokenSteps?: readonly TokenStep[]
}): { fetch: (url: string, init?: RequestInit) => Promise<Response>; seen: string[] } {
  const seen: string[] = []
  const steps = [...(options.tokenSteps ?? [])]
  const user = options.user ?? { id: 123, login: 'alice' }
  const json = { 'content-type': 'application/json' }
  const fetch = async (url: string, init?: RequestInit): Promise<Response> => {
    const bodyText = typeof init?.body === 'string' ? init.body : ''
    if (url.includes('/login/device/code')) {
      seen.push(`device-code:${bodyText}`)
      return new Response(JSON.stringify({
        device_code: 'dev-code-xyz',
        user_code: 'ABCD-EFGH',
        verification_uri: 'https://github.com/login/device',
        expires_in: 900,
        interval: 5,
      }), { status: 200, headers: json })
    }
    if (url.includes('/login/oauth/access_token')) {
      seen.push(`token:${bodyText}`)
      const step = steps.shift() ?? { error: 'authorization_pending' }
      return new Response(JSON.stringify(step), { status: 200, headers: json })
    }
    if (url.includes('/user')) {
      seen.push(`user:${String(init?.headers?.['authorization'] ?? '')}`)
      return new Response(JSON.stringify(user), { status: 200, headers: json })
    }
    return new Response('nope', { status: 404 })
  }
  return { fetch, seen }
}

function stateFile(): string {
  return join(mkdtempSync(join(tmpdir(), 'dsh-github-test-')), 'github-auth.json')
}

function make(options: {
  readonly clientId?: string
  readonly allowedUserIds?: readonly number[]
  readonly maxConcurrentFlows?: number
  readonly startRateLimit?: number
  readonly tokenSteps?: readonly TokenStep[]
  readonly user?: { id: number; login: string }
} = {}): { service: GithubAuthService; file: string; seen: string[]; clock: { value: number; advance: (ms: number) => void } } {
  const file = stateFile()
  const { fetch, seen } = fakeGithub({ tokenSteps: options.tokenSteps, user: options.user })
  const logged: string[] = []
  const logger = {
    info: (fields: Record<string, unknown>) => { logged.push(JSON.stringify(fields)) },
    warn: (fields: Record<string, unknown>) => { logged.push(JSON.stringify(fields)) },
  }
  // Controllable clock: the service must respect GitHub's polling interval,
  // so polls advance the clock past nextPollAt before the next call.
  const clock = { value: 1_000_000, advance: (ms: number) => { clock.value += ms } }
  // Client id resolution mirrors production: an absent option falls back to
  // the embedded official DEFAULT_GITHUB_CLIENT_ID; an explicit value wins.
  const clientId = Object.prototype.hasOwnProperty.call(options, 'clientId')
    ? options.clientId
    : undefined
  const service = createGithubAuthService({
    clientId,
    allowedUserIds: options.allowedUserIds ?? [],
    stateFile: file,
    logger,
    fetchFn: fetch,
    maxConcurrentFlows: options.maxConcurrentFlows,
    startRateLimit: options.startRateLimit,
    now: () => clock.value,
  })
  return { service, file, seen, clock }
}

describe('GitHub device flow', () => {
  it('issues a flow and walks pending → slow_down → ready (bind persists identity only)', async () => {
    const { service, file, clock } = make({
      tokenSteps: [
        { error: 'authorization_pending' },
        { error: 'slow_down' },
        { access_token: 'gho_top_secret_token_123', token_type: 'bearer' },
      ],
    })
    const flow = await service.bindStart()
    expect(typeof flow).not.toBe('string')
    if (typeof flow === 'string') return
    expect(flow.userCode).toBe('ABCD-EFGH')
    expect(flow.verificationUri).toBe('https://github.com/login/device')
    expect(JSON.stringify(flow)).not.toContain('device-code-xyz') // device_code never leaves the service

    clock.advance(6_000)
    const pending = await service.bindPoll(flow.flowId)
    expect(pending.status).toBe('pending')

    clock.advance(6_000)
    const slowed = await service.bindPoll(flow.flowId)
    expect(slowed.status).toBe('slow_down')

    clock.advance(11_000)
    const ready = await service.bindPoll(flow.flowId)
    expect(ready).toEqual({ status: 'ready', githubUserId: 123, login: 'alice' })

    const persisted = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
    expect(Object.keys(persisted).sort()).toEqual(['boundAt', 'githubLogin', 'githubUserId'])
    expect(persisted.githubUserId).toBe(123)
    expect(JSON.stringify(persisted)).not.toContain('gho_top_secret_token_123') // token never persisted
    expect(JSON.stringify(persisted)).not.toContain('dev-code-xyz') // device_code never persisted

    const status = await service.status()
    expect(status.bound).toBe(true)
    expect(status.githubLogin).toBe('alice')
  })

  it('never writes or logs the access token', async () => {
    const file = stateFile()
    const logged: string[] = []
    const { fetch, seen } = fakeGithub({ tokenSteps: [{ access_token: 'gho_never_leak_999', token_type: 'bearer' }] })
    const clock = { value: 1_000_000, advance: (ms: number) => { clock.value += ms } }
    const service = createGithubAuthService({
      clientId: 'Iv1.test',
      allowedUserIds: [123],
      stateFile: file,
      logger: {
        info: (fields) => { logged.push(JSON.stringify(fields)) },
        warn: (fields) => { logged.push(JSON.stringify(fields)) },
      },
      fetchFn: fetch,
      now: () => clock.value,
    })
    const flow = await service.bindStart()
    if (typeof flow === 'string') throw new Error('bindStart failed')
    clock.advance(6_000)
    await service.bindPoll(flow.flowId)
    const persisted = readFileSync(file, 'utf8')
    // The token is carried ONLY inside the outgoing /user request (that is
    // its single use); it must never reach disk or the logs. The fake's
    // `seen` log mirrors the network, so only persisted + logged are checked.
    const everything = JSON.stringify({ persisted, logged })
    expect(everything).not.toContain('gho_never_leak_999')
    expect(everything).not.toContain('dev-code-xyz')
  })

  it('rejects a login by a non-allowed user (immutable id check)', async () => {
    const { service, clock } = make({
      allowedUserIds: [456], // only user 456 is allowed
      user: { id: 123, login: 'alice' },
      tokenSteps: [{ access_token: 'gho_x', token_type: 'bearer' }],
    })
    const flow = await service.remoteStart()
    expect(typeof flow).not.toBe('string')
    if (typeof flow === 'string') return
    clock.advance(6_000)
    const result = await service.remotePoll(flow.flowId)
    expect(result.status).toBe('wrong-user')
  })

  it('allows a login by an allowed user', async () => {
    const { service, clock } = make({
      allowedUserIds: [123],
      user: { id: 123, login: 'alice' },
      tokenSteps: [{ access_token: 'gho_x', token_type: 'bearer' }],
    })
    const flow = await service.remoteStart()
    if (typeof flow === 'string') throw new Error('remoteStart failed')
    clock.advance(6_000)
    const result = await service.remotePoll(flow.flowId)
    expect(result).toEqual({ status: 'ready', login: 'alice' })
  })

  it('handles denied and expired', async () => {
    const denied = make({ tokenSteps: [{ error: 'access_denied' }] })
    const deniedFlow = await denied.service.bindStart()
    if (typeof deniedFlow === 'string') throw new Error('bindStart failed')
    denied.clock.advance(6_000)
    expect((await denied.service.bindPoll(deniedFlow.flowId)).status).toBe('denied')

    const expired = make({ tokenSteps: [{ error: 'expired_token' }] })
    const expiredFlow = await expired.service.bindStart()
    if (typeof expiredFlow === 'string') throw new Error('bindStart failed')
    expired.clock.advance(6_000)
    expect((await expired.service.bindPoll(expiredFlow.flowId)).status).toBe('expired')
  })

  it('unknown/expired flows resolve to not-found; cancel works', async () => {
    const { service } = make()
    expect((await service.bindPoll('does-not-exist')).status).toBe('not-found')

    const flow = await service.bindStart()
    if (typeof flow === 'string') throw new Error('bindStart failed')
    expect(await service.cancel(flow.flowId)).toBe(true)
    expect((await service.bindPoll(flow.flowId)).status).toBe('not-found')
  })

  it('bounds concurrent flows and the global start rate', async () => {
    const busy = make({ maxConcurrentFlows: 2 })
    const a = await busy.service.bindStart()
    const b = await busy.service.bindStart()
    if (typeof a === 'string' || typeof b === 'string') throw new Error('flows should start')
    expect(await busy.service.bindStart()).toBe('busy')

    const limited = make({ startRateLimit: 1 })
    await limited.service.bindStart()
    expect(await limited.service.bindStart()).toBe('rate-limited')
  })

  it('fails closed when a flow expires (TTL cleanup)', async () => {
    const { service, clock } = make()
    const flow = await service.bindStart()
    if (typeof flow === 'string') throw new Error('bindStart failed')
    clock.advance(60 * 60_000) // long past expiry
    expect((await service.bindPoll(flow.flowId)).status).toBe('not-found')
  })

  it('uses the embedded official Client ID by default and honors the override', async () => {
    // No override: the official public Client ID is used (feature enabled).
    const { service, seen } = make({})
    expect(service.enabled).toBe(true)
    expect(service.remoteEnabled).toBe(false) // no allowed ids bound yet
    const flow = await service.bindStart()
    expect(typeof flow).not.toBe('string')
    expect(seen.some(entry => entry.includes('client_id=Ov23liTQU2c8uvhMHoqm'))).toBe(true)

    // Explicit override for forks / self-hosting.
    const { service: forkService, seen: forkSeen } = make({ clientId: 'Iv1.fork-override' })
    expect(forkService.enabled).toBe(true)
    const forkFlow = await forkService.bindStart()
    expect(typeof forkFlow).not.toBe('string')
    expect(forkSeen.some(entry => entry.includes('client_id=Iv1.fork-override'))).toBe(true)
  })

  it('enables remote login after binding an identity (no config allow-list needed)', async () => {
    // Regression for the real-device E2E: /pair's GitHub button must appear
    // once an identity is bound, even with an empty config allow-list.
    const { service, clock } = make({ tokenSteps: [{ access_token: 'gho_x', token_type: 'bearer' }] })
    expect(service.remoteEnabled).toBe(false) // nothing allowed yet
    const flow = await service.bindStart()
    if (typeof flow === 'string') throw new Error('bindStart failed')
    clock.advance(6_000)
    await service.bindPoll(flow.flowId)
    expect((await service.status()).bound).toBe(true)
    expect(service.remoteEnabled).toBe(true) // the bound identity counts
  })

  it('status distinguishes configured / bound / remote-login-available (R06A semantics)', async () => {
    // Fresh install with the embedded official Client ID: configured, NOT
    // bound, remote login NOT available until an identity is bound.
    const fresh = make({})
    const freshStatus = await fresh.service.status()
    expect(freshStatus).toEqual({ configured: true, bound: false, remoteLoginAvailable: false })

    // Config allow-list alone makes remote login available without binding.
    const allowListed = make({ allowedUserIds: [123] })
    expect((await allowListed.service.status()).remoteLoginAvailable).toBe(true)

    // After binding, remote login becomes available (no config allow-list).
    const bound = make({ tokenSteps: [{ access_token: 'gho_x', token_type: 'bearer' }] })
    const flow = await bound.service.bindStart()
    if (typeof flow === 'string') throw new Error('bindStart failed')
    bound.clock.advance(6_000)
    await bound.service.bindPoll(flow.flowId)
    const afterBind = await bound.service.status()
    expect(afterBind.configured).toBe(true)
    expect(afterBind.bound).toBe(true)
    expect(afterBind.remoteLoginAvailable).toBe(true)
  })

  it('unbind removes the bound identity', async () => {
    const { service, file, clock } = make({
      tokenSteps: [{ access_token: 'gho_x', token_type: 'bearer' }],
    })
    const flow = await service.bindStart()
    if (typeof flow === 'string') throw new Error('bindStart failed')
    clock.advance(6_000)
    await service.bindPoll(flow.flowId)
    expect((await service.status()).bound).toBe(true)
    expect(await service.unbind()).toBe(true)
    expect((await service.status()).bound).toBe(false)
    try {
      readFileSync(file, 'utf8')
      throw new Error('state file should be gone')
    } catch (error) {
      expect((error as NodeJS.ErrnoException).code).toBe('ENOENT')
    }
  })
})
