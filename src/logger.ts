export interface LogFields {
  readonly event: string
  readonly method?: string | undefined
  readonly path?: string
  readonly status?: number
}

export interface GatewayLogger {
  info(fields: LogFields): void
  warn(fields: LogFields): void
}

/** Emit only allowlisted operational fields; never accept arbitrary error or request objects. */
export const jsonLogger: GatewayLogger = {
  info(fields) {
    process.stdout.write(`${JSON.stringify({ time: new Date().toISOString(), level: 'info', ...fields })}\n`)
  },
  warn(fields) {
    process.stderr.write(`${JSON.stringify({ time: new Date().toISOString(), level: 'warn', ...fields })}\n`)
  },
}

export function safePath(rawUrl: string | undefined): string {
  try {
    return new URL(rawUrl ?? '/', 'http://gateway.invalid').pathname
  } catch {
    return '<invalid>'
  }
}
