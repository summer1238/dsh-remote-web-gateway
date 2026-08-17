import type { IncomingMessage } from 'node:http'
import { singleHeader } from './headers.js'

export class RequestPolicyError extends Error {
  constructor() {
    super('request policy rejected')
    this.name = 'RequestPolicyError'
  }
}

function exactOrigin(raw: string, expected: URL): boolean {
  try {
    return new URL(raw).origin === raw && raw === expected.origin
  } catch {
    return false
  }
}

function commonChecks(request: IncomingMessage, publicOrigin: URL): void {
  const host = singleHeader(request.headers, 'host')
  if (host === undefined || host.toLowerCase() !== publicOrigin.host) throw new RequestPolicyError()
  if (singleHeader(request.headers, 'sec-fetch-site') === 'cross-site') throw new RequestPolicyError()
  const requestOrigin = singleHeader(request.headers, 'origin')
  if (requestOrigin !== undefined && !exactOrigin(requestOrigin, publicOrigin)) throw new RequestPolicyError()
}

/** Enforce the public same-origin browser policy before an ordinary HTTP proxy request. */
export function enforceHttpRequestPolicy(request: IncomingMessage, publicOrigin: URL): void {
  commonChecks(request, publicOrigin)
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const requestOrigin = singleHeader(request.headers, 'origin')
    if (requestOrigin === undefined || !exactOrigin(requestOrigin, publicOrigin)) throw new RequestPolicyError()
  }
}

/** Enforce a same-origin browser WebSocket handshake before accepting the upgrade. */
export function enforceWebSocketRequestPolicy(request: IncomingMessage, publicOrigin: URL): void {
  commonChecks(request, publicOrigin)
  const requestOrigin = singleHeader(request.headers, 'origin')
  if (requestOrigin === undefined || !exactOrigin(requestOrigin, publicOrigin)) throw new RequestPolicyError()
  if (singleHeader(request.headers, 'upgrade')?.toLowerCase() !== 'websocket') throw new RequestPolicyError()
}
