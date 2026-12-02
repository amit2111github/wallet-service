const { AsyncLocalStorage } = require('node:async_hooks')

const storage = new AsyncLocalStorage()

const runWithTraceId = ({ traceId, work }) => storage.run({ traceId }, work)

const getTraceId = () => storage.getStore()?.traceId ?? 'no-trace'

module.exports = { runWithTraceId, getTraceId }
