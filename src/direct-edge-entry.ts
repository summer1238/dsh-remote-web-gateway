import { loadDirectEdgeConfig } from './direct-edge-config.js'
import { startDirectEdge } from './direct-edge.js'
import { jsonLogger } from './logger.js'

const edge = await startDirectEdge(loadDirectEdgeConfig(), jsonLogger)

let stopping = false
const stop = (): void => {
  if (stopping) return
  stopping = true
  void edge.close().then(
    () => { process.exitCode = 0 },
    () => { process.exitCode = 1 },
  )
}

process.once('SIGINT', stop)
process.once('SIGTERM', stop)
