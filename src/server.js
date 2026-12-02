const { loadEnvFileIfPresent } = require('./load-env')

loadEnvFileIfPresent()

const { loadConfig } = require('./config')
const { createPool } = require('./db/pool')
const { runMigrations } = require('./db/migrate')
const { createApp } = require('./app')
const { logger, errorFields } = require('./utils/logger')

const SHUTDOWN_TIMEOUT_MS = 10000

const registerShutdown = ({ server, pool }) => {
  const shutdown = signal => {
    logger.info({ checkpoint: 'shutdown-started', signal })
    setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref()
    server.close(async () => {
      await pool.end()
      logger.info({ checkpoint: 'shutdown-complete' })
      process.exit(0)
    })
  }
  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)
}

const start = async () => {
  const config = loadConfig()
  const pool = createPool({ connectionString: config.databaseUrl, max: config.dbPoolMax })
  await runMigrations(pool)
  const server = createApp({ pool }).listen(config.port, () => {
    logger.info({ checkpoint: 'server-listening', port: config.port, docs: `http://localhost:${config.port}/docs` })
  })
  registerShutdown({ server, pool })
}

start().catch(err => {
  logger.error({ fn: 'start', module: 'server', ...errorFields(err) })
  process.exit(1)
})
