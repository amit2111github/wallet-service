const { randomUUID } = require('node:crypto')
const { runWithTraceId } = require('../utils/trace-context')

const TRACE_ID_PATTERN = /^[A-Za-z0-9._-]{1,128}$/

// Reuses a caller's X-Request-Id when it looks safe, otherwise starts a new trace.
const resolveTraceId = incoming => (incoming && TRACE_ID_PATTERN.test(incoming) ? incoming : randomUUID())

const traceIdMiddleware = (req, res, next) => {
  const traceId = resolveTraceId(req.get('X-Request-Id'))
  res.set('X-Request-Id', traceId)
  runWithTraceId({ traceId, work: next })
}

module.exports = { traceIdMiddleware }
