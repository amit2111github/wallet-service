const { logger, errorFields } = require('../utils/logger')

const rollback = async client => {
  try {
    await client.query('ROLLBACK')
    return undefined
  } catch (rollbackErr) {
    logger.error({ fn: 'withTransaction', module: 'db/transaction', checkpoint: 'rollback-failed', ...errorFields(rollbackErr) })
    return rollbackErr
  }
}

// Runs `work` inside BEGIN/COMMIT on one pooled client. Every read and write in `work`
// must use the client it receives, so it sees the transaction's own writes.
const withTransaction = pool => async work => {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await work(client)
    await client.query('COMMIT')
    client.release()
    return result
  } catch (err) {
    const rollbackErr = await rollback(client)
    // A client whose rollback failed is in an unknown state: destroy it rather than reuse it.
    client.release(rollbackErr)
    throw err
  }
}

module.exports = { withTransaction }
