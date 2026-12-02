const { getTraceId } = require('./trace-context')

const LEVEL_RANK = { silent: 0, error: 1, info: 2 }

const configuredRank = () => LEVEL_RANK[process.env.LOG_LEVEL] ?? LEVEL_RANK.info

// traceId is read from the async context, so callers never pass it explicitly.
const write = level => fields => {
  if (LEVEL_RANK[level] > configuredRank()) return
  const line = JSON.stringify({ level, time: new Date().toISOString(), traceId: getTraceId(), ...fields })
  const stream = level === 'error' ? process.stderr : process.stdout
  stream.write(`${line}\n`)
}

const logger = {
  info: write('info'),
  error: write('error')
}

const errorFields = err => ({ message: err.message, stack: err.stack })

module.exports = { logger, errorFields }
