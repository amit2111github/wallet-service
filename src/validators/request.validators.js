const { badRequest } = require('../errors/app-error')

const ACCOUNT_ID_PATTERN = /^[1-9][0-9]{0,15}$/
const IDEMPOTENCY_KEY_PATTERN = /^[\x21-\x7E]{1,255}$/

const isPlainObject = value => typeof value === 'object' && value !== null && !Array.isArray(value)

const isPositiveSafeInteger = value => typeof value === 'number' && Number.isSafeInteger(value) && value > 0

const positiveIntegerError = field => ({ field, message: `${field} must be a positive integer` })

const collectFieldErrors = ({ body, fields }) =>
  fields.filter(field => !isPositiveSafeInteger(body[field])).map(positiveIntegerError)

const throwIfInvalid = fieldErrors => {
  if (fieldErrors.length === 0) return
  throw badRequest({ code: 'VALIDATION_ERROR', message: 'Request validation failed', details: fieldErrors })
}

const assertJsonObject = body => {
  if (isPlainObject(body)) return
  throw badRequest({ code: 'VALIDATION_ERROR', message: 'Request body must be a JSON object' })
}

const parseAccountId = raw => {
  const parsed = Number(raw)
  if (typeof raw === 'string' && ACCOUNT_ID_PATTERN.test(raw) && Number.isSafeInteger(parsed)) return parsed
  throw badRequest({ code: 'INVALID_ACCOUNT_ID', message: 'Account id must be a positive integer', details: { accountId: raw } })
}

const validateDepositBody = body => {
  assertJsonObject(body)
  throwIfInvalid(collectFieldErrors({ body, fields: ['amount'] }))
  return { amount: body.amount }
}

const validateTransferBody = body => {
  assertJsonObject(body)
  throwIfInvalid(collectFieldErrors({ body, fields: ['fromAccountId', 'toAccountId', 'amount'] }))
  const { fromAccountId, toAccountId, amount } = body
  if (fromAccountId === toAccountId) {
    throw badRequest({ code: 'SELF_TRANSFER', message: 'An account cannot transfer to itself', details: { accountId: fromAccountId } })
  }
  return { fromAccountId, toAccountId, amount }
}

// The header is optional. When present it must be 1-255 visible ASCII characters.
const parseIdempotencyKey = raw => {
  if (raw === undefined) return undefined
  if (IDEMPOTENCY_KEY_PATTERN.test(raw)) return raw
  throw badRequest({ code: 'INVALID_IDEMPOTENCY_KEY', message: 'Idempotency-Key must be 1-255 visible ASCII characters' })
}

module.exports = { parseAccountId, validateDepositBody, validateTransferBody, parseIdempotencyKey }
