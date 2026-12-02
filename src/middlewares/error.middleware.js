const { isAppError } = require('../errors/app-error')
const { logger, errorFields } = require('../utils/logger')

const BODY_PARSER_ERRORS = {
  'entity.parse.failed': { status: 400, code: 'INVALID_JSON', message: 'Request body is not valid JSON' },
  'entity.too.large': { status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large' }
}

const toErrorBody = ({ code, message, details }) => ({ error: { code, message, ...(details === undefined ? {} : { details }) } })

const notFoundHandler = (req, res) =>
  res.status(404).json(toErrorBody({ code: 'ROUTE_NOT_FOUND', message: `No route for ${req.method} ${req.path}` }))

// Express recognises error handlers by their four parameters, so `next` must stay.
// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  const context = { fn: 'errorHandler', module: 'middlewares/error', method: req.method, path: req.originalUrl }

  if (isAppError(err)) {
    const { status, code, message, details } = err
    logger.info({ ...context, checkpoint: 'request-rejected', status, code, message })
    return res.status(status).json(toErrorBody({ code, message, details }))
  }

  const parserError = BODY_PARSER_ERRORS[err.type]
  if (parserError) {
    logger.info({ ...context, checkpoint: 'request-rejected', status: parserError.status, code: parserError.code })
    return res.status(parserError.status).json(toErrorBody(parserError))
  }

  logger.error({ ...context, ...errorFields(err), pgCode: err.code })
  return res.status(500).json(toErrorBody({ code: 'INTERNAL_ERROR', message: 'Internal server error' }))
}

module.exports = { notFoundHandler, errorHandler }
