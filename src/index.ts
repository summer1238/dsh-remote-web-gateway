import { createCloudflareAccessAuthenticator, createTrustedRelayAuthenticator } from './auth.js'
import { loadConfig } from './config.js'
import { startGateway } from './gateway.js'
import { jsonLogger } from './logger.js'

const config = loadConfig()
const authenticator = config.auth.mode === 'cloudflare-access'
  ? createCloudflareAccessAuthenticator(config.auth)
  : createTrustedRelayAuthenticator(config.auth)
const gateway = await startGateway(config, { authenticator, logger: jsonLogger })

let stopping = false
const stop = (): void => {
  if (stopping) return
  stopping = true
  void gateway.close().then(
    () => { process.exitCode = 0 },
    () => { process.exitCode = 1 },
  )
}

process.once('SIGINT', stop)
process.once('SIGTERM', stop)
