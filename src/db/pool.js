const { Pool, types } = require('pg')
const { logger, errorFields } = require('../utils/logger')

const INT8_OID = 20

// BIGINT columns come back as strings by default. The accounts_balance_max CHECK keeps
// balances within Number.MAX_SAFE_INTEGER, so parsing to a number is lossless.
types.setTypeParser(INT8_OID, value => Number.parseInt(value, 10))

const createPool = ({ connectionString, max }) => {
  const pool = new Pool({ connectionString, max })
  pool.on('error', err => logger.error({ fn: 'pool.onError', module: 'db/pool', ...errorFields(err) }))
  return pool
}

module.exports = { createPool }
