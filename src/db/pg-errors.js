const { balanceLimitExceeded } = require('../errors/app-error')

const CHECK_VIOLATION = '23514'

const CONSTRAINT_ERRORS = {
  accounts_balance_max: balanceLimitExceeded
}

// Turns known constraint violations into client errors; anything else is rethrown untouched.
const translateDbError = err => {
  const toAppError = err.code === CHECK_VIOLATION && CONSTRAINT_ERRORS[err.constraint]
  if (toAppError) throw Object.assign(toAppError(), { cause: err })
  throw err
}

module.exports = { translateDbError }
