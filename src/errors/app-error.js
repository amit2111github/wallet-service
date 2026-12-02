const createAppError = ({ status, code, message, details }) =>
  Object.assign(new Error(message), { name: 'AppError', isAppError: true, status, code, details })

const isAppError = err => err instanceof Error && err.isAppError === true

const badRequest = ({ code, message, details }) => createAppError({ status: 400, code, message, details })

const accountNotFound = accountId =>
  createAppError({
    status: 404,
    code: 'ACCOUNT_NOT_FOUND',
    message: `Account ${accountId} does not exist`,
    details: { accountId }
  })

const insufficientFunds = ({ accountId, balance, amount }) =>
  createAppError({
    status: 422,
    code: 'INSUFFICIENT_FUNDS',
    message: `Account ${accountId} has insufficient funds`,
    details: { accountId, balance, amount }
  })

const balanceLimitExceeded = () =>
  createAppError({
    status: 422,
    code: 'BALANCE_LIMIT_EXCEEDED',
    message: 'This operation would push a balance above the maximum supported value'
  })

const idempotencyKeyReused = () =>
  createAppError({
    status: 422,
    code: 'IDEMPOTENCY_KEY_REUSED',
    message: 'This Idempotency-Key was already used with a different request'
  })

module.exports = {
  createAppError,
  isAppError,
  badRequest,
  accountNotFound,
  insufficientFunds,
  balanceLimitExceeded,
  idempotencyKeyReused
}
