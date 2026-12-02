const { withTransaction } = require('../db/transaction')
const { translateDbError } = require('../db/pg-errors')
const { insertAccount, findAccountById, lockAccountById, applyBalanceChange } = require('../db/repositories/accounts.repository')
const { insertMovement, insertLedgerEntries } = require('../db/repositories/ledger.repository')
const { accountNotFound } = require('../errors/app-error')
const { parseAccountId, validateDepositBody, parseIdempotencyKey } = require('../validators/request.validators')
const { hashRequest } = require('../utils/request-hash')
const { logger } = require('../utils/logger')
const { runIdempotent } = require('./idempotency.service')
const { toAccountResponse, toDepositResponse } = require('./mappers')

const DEPOSIT_STATUS = 200

const executeDeposit = async (client, { accountId, amount }) => {
  const locked = await lockAccountById(client, accountId)
  if (!locked) throw accountNotFound(accountId)

  const account = await applyBalanceChange(client, { accountId, delta: amount })
  const movement = await insertMovement(client, { kind: 'deposit', fromAccountId: null, toAccountId: accountId, amount })
  await insertLedgerEntries(client, [{ movementId: movement.id, accountId, direction: 'credit', amount }])

  return { status: DEPOSIT_STATUS, body: toDepositResponse({ movement, account }) }
}

const createAccountService = ({ pool }) => {
  const runInTransaction = withTransaction(pool)

  const createAccount = async () => {
    const account = await insertAccount(pool)
    logger.info({ checkpoint: 'account-created', accountId: account.id })
    return toAccountResponse(account)
  }

  const getAccount = async ({ accountId: rawAccountId }) => {
    const accountId = parseAccountId(rawAccountId)
    const account = await findAccountById(pool, accountId)
    if (!account) throw accountNotFound(accountId)
    return toAccountResponse(account)
  }

  const deposit = async ({ accountId: rawAccountId, body, idempotencyKey: rawKey }) => {
    const accountId = parseAccountId(rawAccountId)
    const { amount } = validateDepositBody(body)
    const idempotencyKey = parseIdempotencyKey(rawKey)
    const requestHash = hashRequest({ operation: 'deposit', accountId, body })

    const result = await runInTransaction(client =>
      runIdempotent({ client, idempotencyKey, requestHash, execute: () => executeDeposit(client, { accountId, amount }) })
    ).catch(translateDbError)

    logger.info({ checkpoint: 'deposit-committed', accountId, amount, replayed: result.replayed })
    return result
  }

  return { createAccount, getAccount, deposit }
}

module.exports = { createAccountService }
