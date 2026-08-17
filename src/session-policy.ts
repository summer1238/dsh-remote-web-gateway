import { randomUUID } from 'node:crypto'
import { access, mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { dirname } from 'node:path'

export const MIN_SESSION_HOURS = 1
export const MAX_SESSION_HOURS = 168

export interface SessionPolicyInput {
  readonly idleHours: number
  readonly maxHours: number
}

export interface SessionPolicyRequest {
  readonly idleSessionTimeout: string
  readonly maxSessionDuration: string
  readonly requestedAt: string
}

export type SessionPolicyUpdater = (input: SessionPolicyInput) => Promise<void>

export function validateSessionPolicy(input: SessionPolicyInput): SessionPolicyRequest {
  if (!Number.isInteger(input.idleHours)
    || input.idleHours < MIN_SESSION_HOURS
    || input.idleHours > MAX_SESSION_HOURS) {
    throw new Error(`idleHours must be an integer between ${String(MIN_SESSION_HOURS)} and ${String(MAX_SESSION_HOURS)}`)
  }
  if (!Number.isInteger(input.maxHours)
    || input.maxHours < MIN_SESSION_HOURS
    || input.maxHours > MAX_SESSION_HOURS) {
    throw new Error(`maxHours must be an integer between ${String(MIN_SESSION_HOURS)} and ${String(MAX_SESSION_HOURS)}`)
  }
  if (input.maxHours < input.idleHours) throw new Error('maxHours must be greater than or equal to idleHours')
  return {
    idleSessionTimeout: `${String(input.idleHours)}h`,
    maxSessionDuration: `${String(input.maxHours)}h`,
    requestedAt: new Date().toISOString(),
  }
}

export function createSessionPolicyUpdater(requestFile: string): SessionPolicyUpdater {
  let writing = false
  return async input => {
    if (writing) throw new Error('a session policy update is already pending')
    writing = true
    try {
      const request = validateSessionPolicy(input)
      try {
        await access(requestFile, constants.F_OK)
        throw new Error('a session policy update is already pending')
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }

      await mkdir(dirname(requestFile), { recursive: true })
      const temporary = `${requestFile}.${String(process.pid)}.${randomUUID()}.tmp`
      await writeFile(temporary, JSON.stringify(request), { encoding: 'utf8', mode: 0o600, flag: 'wx' })
      try { await rename(temporary, requestFile) }
      finally { await rm(temporary, { force: true }) }
    } finally {
      writing = false
    }
  }
}
