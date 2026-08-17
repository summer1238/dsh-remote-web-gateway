import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  createSessionPolicyUpdater,
  MAX_SESSION_HOURS,
  validateSessionPolicy,
} from '../src/session-policy.js'

const tempRoots: string[] = []

afterEach(async () => {
  await Promise.all(tempRoots.splice(0).map(async root => { await rm(root, { recursive: true, force: true }) }))
})

describe('session policy updates', () => {
  it('accepts a bounded policy and serializes only durations and a timestamp', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-session-policy-'))
    tempRoots.push(root)
    const requestFile = join(root, 'supervisor', 'session-policy.request.json')
    const update = createSessionPolicyUpdater(requestFile)

    await update({ idleHours: 12, maxHours: 72 })
    const request: unknown = JSON.parse(await readFile(requestFile, 'utf8'))
    expect(request).toMatchObject({ idleSessionTimeout: '12h', maxSessionDuration: '72h' })
    expect(JSON.stringify(request)).not.toMatch(/token|email|provider|cookie|authorization/i)
  })

  it('enforces the first-release range and maximum not shorter than idle', () => {
    expect(() => validateSessionPolicy({ idleHours: 1, maxHours: MAX_SESSION_HOURS })).not.toThrow()
    expect(() => validateSessionPolicy({ idleHours: 0, maxHours: 24 })).toThrow(/idleHours/)
    expect(() => validateSessionPolicy({ idleHours: 8, maxHours: MAX_SESSION_HOURS + 1 })).toThrow(/maxHours/)
    expect(() => validateSessionPolicy({ idleHours: 48, maxHours: 24 })).toThrow(/greater than or equal/)
    expect(() => validateSessionPolicy({ idleHours: 1.5, maxHours: 24 })).toThrow(/idleHours/)
  })

  it('does not overwrite an update that is still pending', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-session-policy-'))
    tempRoots.push(root)
    const requestFile = join(root, 'session-policy.request.json')
    await writeFile(requestFile, '{"existing":true}', 'utf8')
    const update = createSessionPolicyUpdater(requestFile)

    await expect(update({ idleHours: 8, maxHours: 48 })).rejects.toThrow(/already pending/)
    await expect(readFile(requestFile, 'utf8')).resolves.toBe('{"existing":true}')
  })

  it('serializes concurrent submissions so they cannot corrupt the request file', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-session-policy-'))
    tempRoots.push(root)
    const requestFile = join(root, 'session-policy.request.json')
    const update = createSessionPolicyUpdater(requestFile)

    const results = await Promise.allSettled([
      update({ idleHours: 8, maxHours: 48 }),
      update({ idleHours: 12, maxHours: 72 }),
    ])
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter(result => result.status === 'rejected')).toHaveLength(1)
    const persisted: unknown = JSON.parse(await readFile(requestFile, 'utf8'))
    expect(persisted).toEqual(expect.objectContaining({
      idleSessionTimeout: expect.stringMatching(/^(8|12)h$/),
      maxSessionDuration: expect.stringMatching(/^(48|72)h$/),
    }))
  })
})
