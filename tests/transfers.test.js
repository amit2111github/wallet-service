const { createTestContext } = require('./helpers')

const ctx = createTestContext()

beforeEach(() => ctx.resetDatabase())
afterAll(() => ctx.close())

describe('transfers', () => {
  test('moves money and writes one debit and one credit entry', async () => {
    const sender = await ctx.createFundedAccount(10000)
    const receiver = await ctx.createAccount()

    const { body } = await ctx.transfer({ fromAccountId: sender.id, toAccountId: receiver.id, amount: 2500 }).expect(201)

    expect(body).toMatchObject({ fromAccountId: sender.id, toAccountId: receiver.id, amount: 2500, fromBalance: 7500, toBalance: 2500 })
    expect(await ctx.getBalance(sender.id)).toBe(7500)
    expect(await ctx.getBalance(receiver.id)).toBe(2500)

    const { rows } = await ctx.pool.query(
      'SELECT account_id AS "accountId", direction, amount FROM ledger_entries WHERE movement_id = $1 ORDER BY direction DESC',
      [body.id]
    )
    expect(rows).toEqual([
      { accountId: sender.id, direction: 'debit', amount: 2500 },
      { accountId: receiver.id, direction: 'credit', amount: 2500 }
    ])
    for (const { balance, ledgerBalance } of await ctx.getReconciliation([sender.id, receiver.id])) {
      expect(ledgerBalance).toBe(balance)
    }
  })

  test('allows transferring the entire balance', async () => {
    const sender = await ctx.createFundedAccount(300)
    const receiver = await ctx.createAccount()
    await ctx.transfer({ fromAccountId: sender.id, toAccountId: receiver.id, amount: 300 }).expect(201)
    expect(await ctx.getBalance(sender.id)).toBe(0)
  })

  test('refuses a transfer for insufficient funds and leaves balances unchanged', async () => {
    const sender = await ctx.createFundedAccount(1000)
    const receiver = await ctx.createFundedAccount(50)
    const movementsBefore = await ctx.countMovements()

    const { body } = await ctx.transfer({ fromAccountId: sender.id, toAccountId: receiver.id, amount: 1001 }).expect(422)

    expect(body.error).toMatchObject({ code: 'INSUFFICIENT_FUNDS', details: { accountId: sender.id, balance: 1000, amount: 1001 } })
    expect(await ctx.getBalance(sender.id)).toBe(1000)
    expect(await ctx.getBalance(receiver.id)).toBe(50)
    expect(await ctx.countMovements()).toBe(movementsBefore)
  })

  test('rejects a transfer to the same account with 400', async () => {
    const account = await ctx.createFundedAccount(1000)
    const { body } = await ctx.transfer({ fromAccountId: account.id, toAccountId: account.id, amount: 10 }).expect(400)
    expect(body.error.code).toBe('SELF_TRANSFER')
  })

  test('returns 404 when either account does not exist', async () => {
    const account = await ctx.createFundedAccount(1000)

    const unknownReceiver = await ctx.transfer({ fromAccountId: account.id, toAccountId: 987654, amount: 10 }).expect(404)
    expect(unknownReceiver.body.error).toMatchObject({ code: 'ACCOUNT_NOT_FOUND', details: { accountId: 987654 } })

    const unknownSender = await ctx.transfer({ fromAccountId: 987654, toAccountId: account.id, amount: 10 }).expect(404)
    expect(unknownSender.body.error.code).toBe('ACCOUNT_NOT_FOUND')
    expect(await ctx.getBalance(account.id)).toBe(1000)
  })

  test('reports every invalid field with 400', async () => {
    const { body } = await ctx.transfer({ fromAccountId: 'x', toAccountId: -1, amount: 0 }).expect(400)
    expect(body.error.code).toBe('VALIDATION_ERROR')
    expect(body.error.details.map(({ field }) => field)).toEqual(['fromAccountId', 'toAccountId', 'amount'])
  })
})
