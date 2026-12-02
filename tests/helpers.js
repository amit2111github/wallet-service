const request = require('supertest')
const { TEST_DATABASE_URL } = require('./test-database')
const { createPool } = require('../src/db/pool')
const { createApp } = require('../src/app')

const createTestContext = () => {
  const pool = createPool({ connectionString: TEST_DATABASE_URL, max: 20 })
  const server = createApp({ pool }).listen(0)
  const api = () => request(server)

  const resetDatabase = () =>
    pool.query('TRUNCATE ledger_entries, movements, idempotency_keys, accounts RESTART IDENTITY CASCADE')

  const close = async () => {
    await new Promise(resolve => server.close(resolve))
    await pool.end()
  }

  const createAccount = async () => (await api().post('/accounts').expect(201)).body

  const createFundedAccount = async amount => {
    const account = await createAccount()
    await api().post(`/accounts/${account.id}/deposit`).send({ amount }).expect(200)
    return account
  }

  const getBalance = async accountId => (await api().get(`/accounts/${accountId}`).expect(200)).body.balance

  const transfer = ({ fromAccountId, toAccountId, amount, idempotencyKey }) => {
    const req = api().post('/transfers')
    if (idempotencyKey) req.set('Idempotency-Key', idempotencyKey)
    return req.send({ fromAccountId, toAccountId, amount })
  }

  const getReconciliation = async accountIds => {
    const { rows } = await pool.query(
      'SELECT account_id AS "accountId", balance, ledger_balance AS "ledgerBalance" FROM account_reconciliation WHERE account_id = ANY($1) ORDER BY account_id',
      [accountIds]
    )
    return rows
  }

  const countMovements = async () => (await pool.query('SELECT count(*)::int AS count FROM movements')).rows[0].count

  return { pool, api, resetDatabase, close, createAccount, createFundedAccount, getBalance, transfer, getReconciliation, countMovements }
}

module.exports = { createTestContext }
