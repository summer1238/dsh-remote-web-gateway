import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { request as httpsRequest } from 'node:https'
import { createServer } from 'node:http'
import type { IncomingHttpHeaders } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import WebSocket, { WebSocketServer } from 'ws'
import { createTrustedRelayAuthenticator } from '../src/auth.js'
import { startDirectEdge } from '../src/direct-edge.js'
import type { RunningDirectEdge } from '../src/direct-edge.js'
import { startGateway } from '../src/gateway.js'
import type { RunningGateway } from '../src/gateway.js'
import { capturedLogs, close, listen, testConfig } from './helpers.js'

interface TestPki {
  readonly ca: Buffer
  readonly clientCertificate: Buffer
  readonly clientKey: Buffer
  readonly serverCertificateFile: string
  readonly serverKeyFile: string
  readonly caFile: string
}

const relayToken = Buffer.alloc(32, 29).toString('base64url')
let pkiDirectory = ''
let pki: TestPki

function openssl(...args: string[]): void {
  execFileSync('openssl', args, {
    cwd: pkiDirectory,
    stdio: 'pipe',
    env: { ...process.env, OPENSSL_CONF: join(pkiDirectory, 'openssl.cnf') },
  })
}

function createPki(): TestPki {
  pkiDirectory = mkdtempSync(join(tmpdir(), 'dsh-edge-test-'))
  writeFileSync(join(pkiDirectory, 'openssl.cnf'), '[req]\ndistinguished_name=dn\n[dn]\n')
  writeFileSync(join(pkiDirectory, 'server.ext'), 'subjectAltName=IP:127.0.0.1\nextendedKeyUsage=serverAuth\n')
  writeFileSync(join(pkiDirectory, 'client.ext'), 'extendedKeyUsage=clientAuth\n')
  openssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'ca.key', '-out', 'ca.crt', '-subj', '/CN=DSH Test CA', '-days', '1')
  openssl('req', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'server.key', '-out', 'server.csr', '-subj', '/CN=127.0.0.1')
  openssl('x509', '-req', '-in', 'server.csr', '-CA', 'ca.crt', '-CAkey', 'ca.key', '-CAcreateserial', '-out', 'server.crt', '-days', '1', '-extfile', 'server.ext')
  openssl('req', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'client.key', '-out', 'client.csr', '-subj', '/CN=phone-test')
  openssl('x509', '-req', '-in', 'client.csr', '-CA', 'ca.crt', '-CAkey', 'ca.key', '-CAcreateserial', '-out', 'client.crt', '-days', '1', '-extfile', 'client.ext')
  return {
    ca: readFileSync(join(pkiDirectory, 'ca.crt')),
    clientCertificate: readFileSync(join(pkiDirectory, 'client.crt')),
    clientKey: readFileSync(join(pkiDirectory, 'client.key')),
    serverCertificateFile: join(pkiDirectory, 'server.crt'),
    serverKeyFile: join(pkiDirectory, 'server.key'),
    caFile: join(pkiDirectory, 'ca.crt'),
  }
}

async function freePort(): Promise<number> {
  const server = createServer()
  const value = await listen(server)
  await close(server)
  return value
}

function get(path: string, port: number, withClientCertificate: boolean): Promise<{ status: number | undefined; body: string }> {
  return new Promise((resolve, reject) => {
    const request = httpsRequest({
      hostname: '127.0.0.1',
      port,
      path,
      method: 'GET',
      ca: pki.ca,
      ...(withClientCertificate ? { cert: pki.clientCertificate, key: pki.clientKey } : {}),
    }, (response) => {
      const chunks: Buffer[] = []
      response.on('data', chunk => chunks.push(Buffer.from(chunk)))
      response.on('end', () => resolve({ status: response.statusCode, body: Buffer.concat(chunks).toString() }))
    })
    request.once('error', reject)
    request.end()
  })
}

function opened(socket: WebSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.once('open', resolve)
    socket.once('error', reject)
  })
}

function nextMessage(socket: WebSocket): Promise<string> {
  return new Promise((resolve, reject) => {
    socket.once('message', data => resolve(data.toString()))
    socket.once('error', reject)
  })
}

describe('direct public mTLS edge', () => {
  const upstreams: ReturnType<typeof createServer>[] = []
  const gateways: RunningGateway[] = []
  const edges: RunningDirectEdge[] = []
  const clients: WebSocket[] = []

  beforeAll(() => { pki = createPki() })

  afterEach(async () => {
    for (const client of clients.splice(0)) client.terminate()
    await Promise.all(edges.splice(0).map(edge => edge.close()))
    await Promise.all(gateways.splice(0).map(gateway => gateway.close()))
    await Promise.all(upstreams.splice(0).map(close))
  })

  afterAll(() => {
    if (pkiDirectory !== '') rmSync(pkiDirectory, { recursive: true, force: true })
  })

  async function startChain(upstream: ReturnType<typeof createServer>): Promise<{ edgePort: number; publicOrigin: URL }> {
    upstreams.push(upstream)
    const upstreamPort = await listen(upstream)
    const edgePort = await freePort()
    const publicOrigin = new URL(`https://127.0.0.1:${String(edgePort)}`)
    const gatewayConfig = { ...testConfig(upstreamPort), publicOrigin }
    const gateway = await startGateway(gatewayConfig, {
      authenticator: createTrustedRelayAuthenticator({ token: relayToken }),
      logger: capturedLogs().logger,
    })
    gateways.push(gateway)
    const gatewayPort = (gateway.server.address() as AddressInfo).port
    const edge = await startDirectEdge({
      listenHost: '0.0.0.0',
      port: edgePort,
      upstream: new URL(`http://127.0.0.1:${String(gatewayPort)}`),
      publicOrigin,
      relayToken,
      certificateFile: pki.serverCertificateFile,
      privateKeyFile: pki.serverKeyFile,
      clientCaFile: pki.caFile,
    }, capturedLogs().logger)
    edges.push(edge)
    return { edgePort, publicOrigin }
  }

  it('requires a trusted client certificate and transparently carries HTTP', async () => {
    let seenHeaders: IncomingHttpHeaders = {}
    let requests = 0
    const upstream = createServer((request, response) => {
      requests += 1
      seenHeaders = request.headers
      response.writeHead(200, { 'content-type': 'text/plain' })
      response.end(`DSH:${request.url ?? ''}`)
    })
    const { edgePort } = await startChain(upstream)

    await expect(get('/api/test?private=query', edgePort, false)).rejects.toThrow()
    expect(requests).toBe(0)

    const response = await get('/api/test?private=query', edgePort, true)
    expect(response).toEqual({ status: 200, body: 'DSH:/api/test?private=query' })
    expect(requests).toBe(1)
    expect(seenHeaders.host).toBe(`127.0.0.1:${String((upstream.address() as AddressInfo).port)}`)
    expect(seenHeaders['x-dsh-relay-authorization']).toBeUndefined()
  })

  it('carries an authenticated WebSocket through edge and gateway', async () => {
    let seenHeaders: IncomingHttpHeaders = {}
    const upstream = createServer()
    const websocketServer = new WebSocketServer({ noServer: true })
    upstream.on('upgrade', (request, socket, head) => {
      seenHeaders = request.headers
      websocketServer.handleUpgrade(request, socket, head, (websocket) => websocket.send('edge-frame'))
    })
    const { edgePort, publicOrigin } = await startChain(upstream)
    const client = new WebSocket(`wss://127.0.0.1:${String(edgePort)}/api/events.mux`, {
      origin: publicOrigin.origin,
      ca: pki.ca,
      cert: pki.clientCertificate,
      key: pki.clientKey,
    })
    clients.push(client)
    const [, message] = await Promise.all([opened(client), nextMessage(client)])
    expect(message).toBe('edge-frame')
    expect(seenHeaders.origin).toBe(`http://127.0.0.1:${String((upstream.address() as AddressInfo).port)}`)
    expect(seenHeaders['x-dsh-relay-authorization']).toBeUndefined()
    websocketServer.close()
  })
})
