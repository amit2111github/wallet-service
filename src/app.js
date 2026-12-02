const express = require('express')
const swaggerUi = require('swagger-ui-express')
const { traceIdMiddleware } = require('./middlewares/trace-id.middleware')
const { requestLoggerMiddleware } = require('./middlewares/request-logger.middleware')
const { notFoundHandler, errorHandler } = require('./middlewares/error.middleware')
const { createAccountRoutes } = require('./routes/accounts.routes')
const { createTransferRoutes } = require('./routes/transfers.routes')
const { createAccountService } = require('./services/accounts.service')
const { createTransferService } = require('./services/transfers.service')
const { openApiSpec } = require('./docs/openapi')

const createApp = ({ pool }) => {
  const accountService = createAccountService({ pool })
  const transferService = createTransferService({ pool })

  const app = express()
  app.disable('x-powered-by')
  app.use(traceIdMiddleware)
  app.use(requestLoggerMiddleware)
  app.use(express.json({ limit: '10kb' }))

  app.get('/health', async (req, res) => {
    await pool.query('SELECT 1')
    res.json({ status: 'ok' })
  })
  app.get('/openapi.json', (req, res) => res.json(openApiSpec))
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec))

  app.use('/accounts', createAccountRoutes({ accountService }))
  app.use('/transfers', createTransferRoutes({ transferService }))

  app.use(notFoundHandler)
  app.use(errorHandler)
  return app
}

module.exports = { createApp }
