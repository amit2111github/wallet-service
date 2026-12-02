// Returns true if this transaction now owns the key. If another in-flight transaction holds
// the same key, Postgres makes this INSERT wait until that transaction commits or rolls back.
const claimIdempotencyKey = async (db, { key, requestHash }) => {
  const { rowCount } = await db.query(
    'INSERT INTO idempotency_keys (key, request_hash) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING',
    [key, requestHash]
  )
  return rowCount === 1
}

const findIdempotencyRecord = async (db, key) => {
  const { rows } = await db.query(
    `SELECT key, request_hash AS "requestHash", response_status AS "responseStatus", response_body AS "responseBody"
     FROM idempotency_keys WHERE key = $1`,
    [key]
  )
  return rows[0] ?? null
}

const saveIdempotentResponse = async (db, { key, status, body }) => {
  await db.query('UPDATE idempotency_keys SET response_status = $2, response_body = $3 WHERE key = $1', [
    key,
    status,
    JSON.stringify(body)
  ])
}

module.exports = { claimIdempotencyKey, findIdempotencyRecord, saveIdempotentResponse }
