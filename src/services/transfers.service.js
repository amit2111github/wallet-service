const { withTransaction } = require('../db/transaction')
const { translateDbError } = require('../db/pg-errors')
const { lockAccountById, applyBalanceChange } = require('../db/repositories/accounts.repository')
const { insertMovement, insertLedgerEntries } = require('../db/repositories/ledger.repository')
const { accountNotFound, insufficientFunds } = require('../errors/app-error')
const { validateTransferBody, parseIdempotencyKey } = require('../validators/request.validators')
const { hashRequest } = require('../utils/request-hash')
const { logger } = require('../utils/logger')
const { runIdempotent } = require('./idempotency.service')
const { toTransferResponse } = require('./mappers')

const TRANSFER_STATUS = 201

const ascending = (a, b) => a - b

// Every transfer locks its two rows lowest id first. Two transfers between the same pair,
// in either direction, therefore queue on the same first lock instead of deadlocking.
// The loop is sequential on purpose: the order of lock acquisition is the whole point.
const lockAccountsInIdOrder = async (client, accountIds) => {
  const lockedById = new Map()
  for (const accountId of [...accountIds].sort(ascending)) {
    const account = await lockAccountById(client, accountId)
    if (!account) throw accountNotFound(accountId)
    lockedById.set(accountId, account)
  }
  return lockedById
}

const executeTransfer = async (client, { fromAccountId, toAccountId, amount }) => {
  const lockedById = await lockAccountsInIdOrder(client, [fromAccountId, toAccountId])

  // Read the balance only after the lock is held; no other transfer can change it now.
  const { balance } = lockedById.get(fromAccountId)
  if (balance < amount) throw insufficientFunds({ accountId: fromAccountId, balance, amount })

  const sender = await applyBalanceChange(client, { accountId: fromAccountId, delta: -amount })
  const receiver = await applyBalanceChange(client, { accountId: toAccountId, delta: amount })
  const movement = await insertMovement(client, { kind: 'transfer', fromAccountId, toAccountId, amount })
  await insertLedgerEntries(client, [
    { movementId: movement.id, accountId: fromAccountId, direction: 'debit', amount },
    { movementId: movement.id, accountId: toAccountId, direction: 'credit', amount }
  ])

  return { status: TRANSFER_STATUS, body: toTransferResponse({ movement, sender, receiver }) }
}

const createTransferService = ({ pool }) => {
  const runInTransaction = withTransaction(pool)

  const createTransfer = async ({ body, idempotencyKey: rawKey }) => {
    const transfer = validateTransferBody(body)
    const idempotencyKey = parseIdempotencyKey(rawKey)
    const requestHash = hashRequest({ operation: 'transfer', body })

    const result = await runInTransaction(client =>
      runIdempotent({ client, idempotencyKey, requestHash, execute: () => executeTransfer(client, transfer) })
    ).catch(translateDbError)

    logger.info({ checkpoint: 'transfer-committed', ...transfer, transferId: result.body.id, replayed: result.replayed })
    return result
  }

  return { createTransfer }
}

module.exports = { createTransferService }
