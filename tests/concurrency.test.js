const { createTestContext } = require('./helpers')

const ctx = createTestContext()

beforeEach(() => ctx.resetDatabase())
afterAll(() => ctx.close())

const TRANSFER_COUNT = 50
const STARTING_BALANCE = 400

// Amounts are large relative to the balances, so some transfers must be refused mid-race.
const buildTransfers = ({ a, b }) =>
  Array.from({ length: TRANSFER_COUNT }, (_, index) => {
    const forward = index % 2 === 0
    return {
      fromAccountId: forward ? a.id : b.id,
      toAccountId: forward ? b.id : a.id,
      amount: 100 + ((index * 37) % 400)
    }
  })

describe('concurrent transfers', () => {
  test('50 parallel transfers in both directions keep money conserved and the ledger reconciled', async () => {
    const a = await ctx.createFundedAccount(STARTING_BALANCE)
    const b = await ctx.createFundedAccount(STARTING_BALANCE)

    const responses = await Promise.all(buildTransfers({ a, b }).map(ctx.transfer))

    // No deadlocks or 500s: every request either committed or was refused for funds.
    const statuses = responses.map(({ status }) => status)
    expect(statuses.every(status => status === 201 || status === 422)).toBe(true)
    const committed = responses.filter(({ status }) => status === 201)
    expect(committed.length).toBeGreaterThan(0)
    const refused = responses.filter(({ status }) => status === 422)
    expect(refused.every(({ body }) => body.error.code === 'INSUFFICIENT_FUNDS')).toBe(true)

    // No balance observed after any committed transfer went negative.
    for (const { body } of committed) {
      expect(body.fromBalance).toBeGreaterThanOrEqual(0)
      expect(body.toBalance).toBeGreaterThanOrEqual(0)
    }

    const balanceA = await ctx.getBalance(a.id)
    const balanceB = await ctx.getBalance(b.id)
    expect(balanceA).toBeGreaterThanOrEqual(0)
    expect(balanceB).toBeGreaterThanOrEqual(0)
    expect(balanceA + balanceB).toBe(2 * STARTING_BALANCE)

    const reconciliation = await ctx.getReconciliation([a.id, b.id])
    for (const { balance, ledgerBalance } of reconciliation) {
      expect(ledgerBalance).toBe(balance)
    }

    const { rows } = await ctx.pool.query(
      `SELECT count(*)::int AS entries,
              COALESCE(SUM(le.amount) FILTER (WHERE le.direction = 'debit'), 0)::bigint AS debits,
              COALESCE(SUM(le.amount) FILTER (WHERE le.direction = 'credit'), 0)::bigint AS credits
       FROM ledger_entries le JOIN movements m ON m.id = le.movement_id
       WHERE m.kind = 'transfer'`
    )
    expect(rows[0].entries).toBe(committed.length * 2)
    expect(rows[0].debits).toBe(rows[0].credits)
  })
})
