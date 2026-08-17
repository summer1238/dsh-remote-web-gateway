import { Agent, createServer } from 'node:http'
import type { ClientRequest, IncomingMessage, Server, ServerResponse } from 'node:http'
import type { Socket } from 'node:net'
import type { Duplex } from 'node:stream'
import { createProxyServer } from 'http-proxy-3'
import type { Authenticator } from './auth.js'
import type { GatewayConfig } from './config.js'
import { sanitizeCookieHeader, STRIPPED_UPSTREAM_HEADERS } from './headers.js'
import type { GatewayLogger } from './logger.js'
import { safePath } from './logger.js'
import { enforceHttpRequestPolicy, enforceWebSocketRequestPolicy } from './request-policy.js'

export interface GatewayDependencies {
  readonly authenticator: Authenticator
  readonly logger: GatewayLogger
}

export interface RunningGateway {
  readonly server: Server
  readonly healthServer: Server
  close(): Promise<void>
}

function writeHttpError(response: ServerResponse, status: number): void {
  if (response.headersSent) {
    response.destroy()
    return
  }
  response.writeHead(status, {
    'cache-control': 'no-store',
    'content-type': 'text/plain; charset=utf-8',
    'x-content-type-options': 'nosniff',
  })
  response.end(status === 502 ? 'bad gateway' : 'forbidden')
}

function writeUpgradeError(socket: Duplex, status: 401 | 403): void {
  if (!socket.writable) return
  const text = status === 401 ? 'Unauthorized' : 'Forbidden'
  socket.end([
    `HTTP/1.1 ${String(status)} ${text}`,
    'Connection: close',
    'Cache-Control: no-store',
    'Content-Type: text/plain; charset=utf-8',
    `Content-Length: ${String(Buffer.byteLength(text))}`,
    '',
    text,
  ].join('\r\n'))
}

function hardenResponseHeaders(headers: NodeJS.Dict<string | string[]>): void {
  delete headers.server
  headers['strict-transport-security'] = 'max-age=31536000; includeSubDomains'
  headers['x-content-type-options'] = 'nosniff'
  headers['x-frame-options'] = 'DENY'
  headers['content-security-policy'] = "frame-ancestors 'none'"
  headers['referrer-policy'] = 'no-referrer'
}

function normalizeUpstreamHeaders(proxyRequest: ClientRequest, request: IncomingMessage, upstream: URL): void {
  proxyRequest.setHeader('host', upstream.host)
  if (request.headers.origin !== undefined) proxyRequest.setHeader('origin', upstream.origin)
  else proxyRequest.removeHeader('origin')
  for (const name of STRIPPED_UPSTREAM_HEADERS) proxyRequest.removeHeader(name)
  const cookie = sanitizeCookieHeader(typeof request.headers.cookie === 'string' ? request.headers.cookie : undefined)
  if (cookie === undefined) proxyRequest.removeHeader('cookie')
  else proxyRequest.setHeader('cookie', cookie)
}

async function listen(server: Server, port: number, host: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => {
      server.off('error', reject)
      resolve()
    })
  })
}

async function closeServer(server: Server, sockets: Set<Socket>): Promise<void> {
  if (!server.listening) return
  const closed = new Promise<void>((resolve) => { server.close(() => { resolve() }) })
  server.closeIdleConnections()
  const force = setTimeout(() => {
    for (const socket of sockets) socket.destroy()
  }, 5_000)
  force.unref()
  await closed
  clearTimeout(force)
}

/** Start the authenticated transparent proxy and its separate loopback liveness endpoint. */
export async function startGateway(config: GatewayConfig, dependencies: GatewayDependencies): Promise<RunningGateway> {
  const upstreamAgent = new Agent({ keepAlive: true })
  const proxy = createProxyServer({
    target: config.upstream.origin,
    agent: upstreamAgent,
    ws: true,
    xfwd: false,
    changeOrigin: false,
    prependPath: false,
    ignorePath: false,
  })
  proxy.on('error', () => {})
  proxy.on('proxyReq', (proxyRequest: ClientRequest, request: IncomingMessage) => {
    normalizeUpstreamHeaders(proxyRequest, request, config.upstream)
  })
  proxy.on('proxyReqWs', (proxyRequest: ClientRequest, request: IncomingMessage) => {
    normalizeUpstreamHeaders(proxyRequest, request, config.upstream)
  })
  proxy.on('proxyRes', (proxyResponse: IncomingMessage, request: IncomingMessage) => {
    hardenResponseHeaders(proxyResponse.headers)
    const requestPath = safePath(request.url)
    if (requestPath.startsWith('/api')) {
      proxyResponse.headers['cache-control'] = 'no-store'
      const status = proxyResponse.statusCode
      if (status !== undefined) {
        const fields = { event: 'http_upstream_response', method: request.method, path: requestPath, status }
        if (status >= 500) dependencies.logger.warn(fields)
        else dependencies.logger.info(fields)
      }
    }
  })

  const sockets = new Set<Socket>()
  const server = createServer((request, response) => {
    const requestPath = safePath(request.url)
    void (async () => {
      try {
        enforceHttpRequestPolicy(request, config.publicOrigin)
      } catch {
        dependencies.logger.warn({ event: 'http_rejected_policy', method: request.method, path: requestPath, status: 403 })
        writeHttpError(response, 403)
        return
      }
      try {
        await dependencies.authenticator.authenticate(request.headers)
      } catch {
        dependencies.logger.warn({ event: 'http_rejected_auth', method: request.method, path: requestPath, status: 401 })
        writeHttpError(response, 401)
        return
      }
      dependencies.logger.info({ event: 'http_proxy', method: request.method, path: requestPath })
      proxy.web(request, response, {}, () => {
        dependencies.logger.warn({ event: 'http_upstream_error', method: request.method, path: requestPath, status: 502 })
        writeHttpError(response, 502)
      })
    })()
  })
  server.on('connection', (socket) => {
    sockets.add(socket)
    socket.once('close', () => { sockets.delete(socket) })
  })
  server.on('upgrade', (request, socket, head) => {
    const requestPath = safePath(request.url)
    void (async () => {
      try {
        enforceWebSocketRequestPolicy(request, config.publicOrigin)
      } catch {
        dependencies.logger.warn({ event: 'ws_rejected_policy', method: request.method, path: requestPath, status: 403 })
        writeUpgradeError(socket, 403)
        return
      }
      try {
        await dependencies.authenticator.authenticate(request.headers)
      } catch {
        dependencies.logger.warn({ event: 'ws_rejected_auth', method: request.method, path: requestPath, status: 401 })
        writeUpgradeError(socket, 401)
        return
      }
      dependencies.logger.info({ event: 'ws_proxy', method: request.method, path: requestPath })
      proxy.ws(request, socket, head, {}, () => {
        dependencies.logger.warn({ event: 'ws_upstream_error', method: request.method, path: requestPath, status: 502 })
        socket.destroy()
      })
    })()
  })

  const healthSockets = new Set<Socket>()
  const healthServer = createServer((request, response) => {
    if (request.method === 'GET' && safePath(request.url) === '/healthz') {
      response.writeHead(200, { 'cache-control': 'no-store', 'content-type': 'application/json' })
      response.end('{"status":"ok"}\n')
      return
    }
    response.writeHead(404, { 'cache-control': 'no-store' })
    response.end()
  })
  healthServer.on('connection', (socket) => {
    healthSockets.add(socket)
    socket.once('close', () => { healthSockets.delete(socket) })
  })

  try {
    await listen(server, config.port, config.listenHost)
    await listen(healthServer, config.healthPort, config.listenHost)
  } catch (error) {
    upstreamAgent.destroy()
    await Promise.all([closeServer(server, sockets), closeServer(healthServer, healthSockets)])
    proxy.close()
    throw error
  }

  dependencies.logger.info({ event: 'gateway_started' })
  let closing: Promise<void> | undefined
  return {
    server,
    healthServer,
    close() {
      closing ??= (async () => {
        upstreamAgent.destroy()
        await Promise.all([
          closeServer(server, sockets),
          closeServer(healthServer, healthSockets),
        ])
        proxy.close()
        dependencies.logger.info({ event: 'gateway_stopped' })
      })()
      return closing
    },
  }
}
