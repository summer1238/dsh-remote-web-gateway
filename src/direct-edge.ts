import { readFileSync, statSync } from 'node:fs'
import { Agent } from 'node:http'
import type { ClientRequest, IncomingMessage, ServerResponse } from 'node:http'
import { createServer } from 'node:https'
import type { Server } from 'node:https'
import type { Duplex } from 'node:stream'
import type { TLSSocket } from 'node:tls'
import { createProxyServer } from 'http-proxy-3'
import { TRUSTED_RELAY_HEADER } from './auth.js'
import type { DirectEdgeConfig } from './direct-edge-config.js'
import type { GatewayLogger } from './logger.js'
import { safePath } from './logger.js'
import { enforceHttpRequestPolicy, enforceWebSocketRequestPolicy } from './request-policy.js'

export interface RunningDirectEdge {
  readonly server: Server
  close(): Promise<void>
}

interface TlsFiles {
  readonly cert: Buffer
  readonly key: Buffer
  readonly ca: Buffer
}

function readTlsFiles(config: DirectEdgeConfig): TlsFiles {
  return {
    cert: readFileSync(config.certificateFile),
    key: readFileSync(config.privateKeyFile),
    ca: readFileSync(config.clientCaFile),
  }
}

function tlsStamp(config: DirectEdgeConfig): string {
  return [config.certificateFile, config.privateKeyFile, config.clientCaFile]
    .map(path => `${String(statSync(path).size)}:${String(statSync(path).mtimeMs)}`)
    .join('|')
}

function writeHttpError(response: ServerResponse, status: 403 | 502): void {
  if (response.headersSent) {
    response.destroy()
    return
  }
  const text = status === 502 ? 'bad gateway' : 'forbidden'
  response.writeHead(status, {
    'cache-control': 'no-store',
    'content-type': 'text/plain; charset=utf-8',
    'content-length': String(Buffer.byteLength(text)),
    'x-content-type-options': 'nosniff',
  })
  response.end(text)
}

function writeUpgradeError(socket: Duplex): void {
  if (!socket.writable) return
  socket.end([
    'HTTP/1.1 403 Forbidden',
    'Connection: close',
    'Cache-Control: no-store',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Length: 9',
    '',
    'forbidden',
  ].join('\r\n'))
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

async function closeServer(server: Server, sockets: Set<Duplex>): Promise<void> {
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

/**
 * Start the public HTTPS edge. TLS client certificates authenticate devices;
 * only the loopback origin sees the private machine-to-machine relay token.
 */
export async function startDirectEdge(config: DirectEdgeConfig, logger: GatewayLogger): Promise<RunningDirectEdge> {
  const tlsFiles = readTlsFiles(config)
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
  proxy.on('proxyReq', (proxyRequest: ClientRequest) => {
    proxyRequest.setHeader(TRUSTED_RELAY_HEADER, `Bearer ${config.relayToken}`)
  })
  proxy.on('proxyReqWs', (proxyRequest: ClientRequest) => {
    proxyRequest.setHeader(TRUSTED_RELAY_HEADER, `Bearer ${config.relayToken}`)
  })

  const server = createServer({
    ...tlsFiles,
    requestCert: true,
    rejectUnauthorized: true,
    minVersion: 'TLSv1.2',
    requestTimeout: 0,
    headersTimeout: 60_000,
    keepAliveTimeout: 75_000,
  }, (request, response) => {
    const path = safePath(request.url)
    const socket = request.socket as TLSSocket
    if (!socket.authorized) {
      logger.warn({ event: 'edge_http_rejected_mtls', method: request.method, path, status: 403 })
      writeHttpError(response, 403)
      return
    }
    try {
      enforceHttpRequestPolicy(request, config.publicOrigin)
    } catch {
      logger.warn({ event: 'edge_http_rejected_policy', method: request.method, path, status: 403 })
      writeHttpError(response, 403)
      return
    }
    logger.info({ event: 'edge_http_proxy', method: request.method, path })
    proxy.web(request, response, {}, () => {
      logger.warn({ event: 'edge_upstream_error', method: request.method, path, status: 502 })
      writeHttpError(response, 502)
    })
  })

  const sockets = new Set<Duplex>()
  server.on('connection', (socket) => {
    sockets.add(socket)
    socket.once('close', () => { sockets.delete(socket) })
  })
  server.on('upgrade', (request: IncomingMessage, socket, head) => {
    const path = safePath(request.url)
    const tlsSocket = request.socket as TLSSocket
    if (!tlsSocket.authorized) {
      logger.warn({ event: 'edge_ws_rejected_mtls', method: request.method, path, status: 403 })
      writeUpgradeError(socket)
      return
    }
    try {
      enforceWebSocketRequestPolicy(request, config.publicOrigin)
    } catch {
      logger.warn({ event: 'edge_ws_rejected_policy', method: request.method, path, status: 403 })
      writeUpgradeError(socket)
      return
    }
    logger.info({ event: 'edge_ws_proxy', method: request.method, path })
    proxy.ws(request, socket, head, {}, () => {
      logger.warn({ event: 'edge_ws_upstream_error', method: request.method, path, status: 502 })
      socket.destroy()
    })
  })

  let stamp = tlsStamp(config)
  const reloadTimer = setInterval(() => {
    try {
      const nextStamp = tlsStamp(config)
      if (nextStamp === stamp) return
      server.setSecureContext(readTlsFiles(config))
      stamp = nextStamp
      logger.info({ event: 'edge_tls_reloaded' })
    } catch {
      logger.warn({ event: 'edge_tls_reload_failed' })
    }
  }, 30_000)
  reloadTimer.unref()

  try {
    await listen(server, config.port, config.listenHost)
  } catch (error) {
    clearInterval(reloadTimer)
    upstreamAgent.destroy()
    proxy.close()
    throw error
  }

  logger.info({ event: 'direct_edge_started' })
  let closing: Promise<void> | undefined
  return {
    server,
    close() {
      closing ??= (async () => {
        clearInterval(reloadTimer)
        upstreamAgent.destroy()
        await closeServer(server, sockets)
        proxy.close()
        logger.info({ event: 'direct_edge_stopped' })
      })()
      return closing
    },
  }
}
