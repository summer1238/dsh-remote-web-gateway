import { describe, expect, it } from 'vitest'
import { loadDirectEdgeConfig } from '../src/direct-edge-config.js'

const TOKEN = Buffer.alloc(32, 23).toString('base64url')
const BASE = {
  DIRECT_EDGE_UPSTREAM_URL: 'http://127.0.0.1:8787',
  PUBLIC_ORIGIN: 'https://203.0.113.10',
  TRUSTED_RELAY_TOKEN: TOKEN,
  DIRECT_EDGE_CERT_FILE: 'C:\\dsh-edge\\server.crt',
  DIRECT_EDGE_KEY_FILE: 'C:\\dsh-edge\\server.key',
  DIRECT_EDGE_CLIENT_CA_FILE: 'C:\\dsh-edge\\client-ca.crt',
}

describe('loadDirectEdgeConfig', () => {
  it('accepts a public mTLS edge with a loopback-only origin', () => {
    const config = loadDirectEdgeConfig(BASE)
    expect(config.listenHost).toBe('0.0.0.0')
    expect(config.port).toBe(443)
    expect(config.upstream.origin).toBe('http://127.0.0.1:8787')
    expect(config.publicOrigin.origin).toBe('https://203.0.113.10')
  })

  it.each([
    ['DIRECT_EDGE_UPSTREAM_URL', 'http://0.0.0.0:8787'],
    ['DIRECT_EDGE_UPSTREAM_URL', 'http://192.168.1.8:8787'],
    ['DIRECT_EDGE_UPSTREAM_URL', 'https://127.0.0.1:8787'],
    ['PUBLIC_ORIGIN', 'http://203.0.113.10'],
    ['PUBLIC_ORIGIN', 'https://203.0.113.10/path'],
    ['TRUSTED_RELAY_TOKEN', 'too-short'],
    ['DIRECT_EDGE_CERT_FILE', 'relative.crt'],
    ['DIRECT_EDGE_KEY_FILE', 'relative.key'],
    ['DIRECT_EDGE_CLIENT_CA_FILE', 'relative-ca.crt'],
    ['DIRECT_EDGE_PORT', '0'],
    ['DIRECT_EDGE_PORT', '65536'],
  ])('rejects unsafe or malformed %s=%s', (name, value) => {
    expect(() => loadDirectEdgeConfig({ ...BASE, [name]: value })).toThrow()
  })
})
