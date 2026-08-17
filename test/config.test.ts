import { describe, expect, it } from 'vitest'
import { loadConfig } from '../src/config.js'

const BASE = {
  GATEWAY_AUTH_MODE: 'cloudflare-access',
  DSH_UPSTREAM_URL: 'http://127.0.0.1:3080',
  PUBLIC_ORIGIN: 'https://dsh.example.com',
  CF_ACCESS_TEAM_DOMAIN: 'https://team.cloudflareaccess.com',
  CF_ACCESS_AUDIENCE: 'audience',
  CF_ACCESS_ALLOWED_EMAILS: 'Owner@Example.com,second@example.com',
}

describe('loadConfig', () => {
  it('accepts the secure loopback topology and normalizes emails', () => {
    const config = loadConfig(BASE)
    expect(config.listenHost).toBe('127.0.0.1')
    expect(config.port).toBe(8787)
    expect(config.healthPort).toBe(8788)
    expect(config.auth.mode).toBe('cloudflare-access')
    if (config.auth.mode !== 'cloudflare-access') throw new Error('unexpected auth mode')
    expect([...config.auth.allowedEmails]).toEqual(['owner@example.com', 'second@example.com'])
  })

  it.each([
    ['DSH_UPSTREAM_URL', 'http://0.0.0.0:3080'],
    ['DSH_UPSTREAM_URL', 'http://192.168.1.2:3080'],
    ['DSH_UPSTREAM_URL', 'https://127.0.0.1:3080'],
    ['PUBLIC_ORIGIN', 'http://dsh.example.com'],
    ['PUBLIC_ORIGIN', 'https://dsh.example.com/path'],
    ['CF_ACCESS_TEAM_DOMAIN', 'https://attacker.example.com'],
    ['CF_ACCESS_ALLOWED_EMAILS', ''],
    ['CF_ACCESS_ALLOWED_EMAILS', 'not-an-email'],
  ])('rejects unsafe or malformed %s=%s', (name, value) => {
    expect(() => loadConfig({ ...BASE, [name]: value })).toThrow()
  })

  it('rejects a shared gateway and health port', () => {
    expect(() => loadConfig({ ...BASE, GATEWAY_PORT: '9000', GATEWAY_HEALTH_PORT: '9000' })).toThrow()
  })

  it('accepts a trusted relay token with at least 256 bits of entropy', () => {
    const config = loadConfig({
      DSH_UPSTREAM_URL: BASE.DSH_UPSTREAM_URL,
      PUBLIC_ORIGIN: 'https://203.0.113.10',
      GATEWAY_AUTH_MODE: 'trusted-relay',
      TRUSTED_RELAY_TOKEN: Buffer.alloc(32, 7).toString('base64url'),
    })
    expect(config.auth).toEqual({
      mode: 'trusted-relay',
      token: Buffer.alloc(32, 7).toString('base64url'),
    })
  })

  it.each([
    '',
    'too-short',
    'a'.repeat(42),
    `${Buffer.alloc(32, 7).toString('base64url')}=`,
  ])('rejects an unsafe trusted relay token %s', (token) => {
    expect(() => loadConfig({
      DSH_UPSTREAM_URL: BASE.DSH_UPSTREAM_URL,
      PUBLIC_ORIGIN: 'https://203.0.113.10',
      GATEWAY_AUTH_MODE: 'trusted-relay',
      TRUSTED_RELAY_TOKEN: token,
    })).toThrow()
  })

  it('rejects an unknown authentication mode', () => {
    expect(() => loadConfig({ ...BASE, GATEWAY_AUTH_MODE: 'none' })).toThrow()
  })
})
