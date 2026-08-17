import { isAbsolute, resolve } from 'node:path'
import { relayToken } from './config.js'

export interface DirectEdgeConfig {
  readonly listenHost: '0.0.0.0'
  readonly port: number
  readonly upstream: URL
  readonly publicOrigin: URL
  readonly relayToken: string
  readonly certificateFile: string
  readonly privateKeyFile: string
  readonly clientCaFile: string
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name]
  if (value === undefined || value.trim() === '') throw new Error(`${name} is required`)
  if (value !== value.trim()) throw new Error(`${name} must not contain surrounding whitespace`)
  return value
}

function port(env: NodeJS.ProcessEnv): number {
  const raw = env.DIRECT_EDGE_PORT ?? '443'
  if (!/^\d+$/.test(raw)) throw new Error('DIRECT_EDGE_PORT must be an integer between 1 and 65535')
  const value = Number(raw)
  if (value < 1 || value > 65535) throw new Error('DIRECT_EDGE_PORT must be an integer between 1 and 65535')
  return value
}

function origin(raw: string, name: string, protocol: 'http:' | 'https:'): URL {
  let value: URL
  try {
    value = new URL(raw)
  } catch {
    throw new Error(`${name} must be an absolute ${protocol.slice(0, -1)} origin`)
  }
  if (value.protocol !== protocol || value.username !== '' || value.password !== ''
    || value.pathname !== '/' || value.search !== '' || value.hash !== '') {
    throw new Error(`${name} must be an absolute ${protocol.slice(0, -1)} origin without credentials, path, query, or fragment`)
  }
  return value
}

function loopbackUpstream(raw: string): URL {
  const value = origin(raw, 'DIRECT_EDGE_UPSTREAM_URL', 'http:')
  if (value.hostname !== '127.0.0.1') {
    throw new Error('DIRECT_EDGE_UPSTREAM_URL must use the IPv4 loopback host 127.0.0.1')
  }
  return value
}

function absoluteFile(raw: string, name: string): string {
  if (!isAbsolute(raw)) throw new Error(`${name} must be an absolute file path`)
  return resolve(raw)
}

/** Parse the separately-run public mTLS edge configuration and fail closed. */
export function loadDirectEdgeConfig(env: NodeJS.ProcessEnv = process.env): DirectEdgeConfig {
  return {
    listenHost: '0.0.0.0',
    port: port(env),
    upstream: loopbackUpstream(required(env, 'DIRECT_EDGE_UPSTREAM_URL')),
    publicOrigin: origin(required(env, 'PUBLIC_ORIGIN'), 'PUBLIC_ORIGIN', 'https:'),
    relayToken: relayToken(required(env, 'TRUSTED_RELAY_TOKEN')),
    certificateFile: absoluteFile(required(env, 'DIRECT_EDGE_CERT_FILE'), 'DIRECT_EDGE_CERT_FILE'),
    privateKeyFile: absoluteFile(required(env, 'DIRECT_EDGE_KEY_FILE'), 'DIRECT_EDGE_KEY_FILE'),
    clientCaFile: absoluteFile(required(env, 'DIRECT_EDGE_CLIENT_CA_FILE'), 'DIRECT_EDGE_CLIENT_CA_FILE'),
  }
}
