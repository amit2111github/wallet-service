const { createAppError, idempotencyKeyReused } = require('../errors/app-error')
const {
  claimIdempotencyKey,
  findIdempotencyRecord,
  saveIdempotentResponse
} = require('../db/repositories/idempotency.repository')
const { logger } = require('../utils/logger')

const replayStoredResponse = ({ record, requestHash }) => {
  if (record.requestHash !== requestHash) throw idempotencyKeyReused()
  // Only committed rows are visible here and they always carry a response; this is a guard.
  if (record.responseStatus === null) {
    throw createAppError({ status: 409, code: 'IDEMPOTENCY_IN_PROGRESS', message: 'A request with this key is still in progress' })
  }
  logger.info({ checkpoint: 'idempotent-replay', idempotencyKey: record.key })
  return { status: record.responseStatus, body: record.responseBody, replayed: true }
}

// Must run inside the same transaction as `execute`, so the key, the money movement and the
// stored response commit together or not at all.
const runIdempotent = async ({ client, idempotencyKey, requestHash, execute }) => {
  if (!idempotencyKey) return { ...(await execute()), replayed: false }

  const claimed = await claimIdempotencyKey(client, { key: idempotencyKey, requestHash })
  if (!claimed) {
    const record = await findIdempotencyRecord(client, idempotencyKey)
    return replayStoredResponse({ record, requestHash })
  }

  const result = await execute()
  await saveIdempotentResponse(client, { key: idempotencyKey, ...result })
  return { ...result, replayed: false }
}

module.exports = { runIdempotent }
