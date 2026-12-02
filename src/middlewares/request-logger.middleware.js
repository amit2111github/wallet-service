const { AsyncResource } = require('node:async_hooks')
const { logger } = require('../utils/logger')

const requestLoggerMiddleware = (req, res, next) => {
  const startedAt = process.hrtime.bigint()
  logger.info({ checkpoint: 'request-received', method: req.method, path: req.originalUrl })

  // Bound so the 'finish' callback keeps this request's trace context.
  res.on(
    'finish',
    AsyncResource.bind(() => {
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6
      logger.info({ checkpoint: 'response-sent', method: req.method, path: req.originalUrl, status: res.statusCode, durationMs })
    })
  )
  next()
}

module.exports = { requestLoggerMiddleware }
