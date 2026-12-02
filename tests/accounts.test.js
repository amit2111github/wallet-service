const { createTestContext } = require('./helpers')

const ctx = createTestContext()

beforeEach(() => ctx.resetDatabase())
afterAll(() => ctx.close())

describe('accounts', () => {
  test('creates an account with a zero balance', async () => {
    const { body } = await ctx.api().post('/accounts').expect(201)
    expect(body).toMatchObject({ id: expect.any(Number), balance: 0 })
  })

  test('reads an account balance', async () => {
    const { id } = await ctx.createFundedAccount(12345)
    const { body } = await ctx.api().get(`/accounts/${id}`).expect(200)
    expect(body).toMatchObject({ id, balance: 12345 })
  })

  test('returns 404 for an unknown account', async () => {
    const { body } = await ctx.api().get('/accounts/999999').expect(404)
    expect(body.error.code).toBe('ACCOUNT_NOT_FOUND')
  })

  test('returns 400 for a malformed account id', async () => {
    const { body } = await ctx.api().get('/accounts/abc').expect(400)
    expect(body.error.code).toBe('INVALID_ACCOUNT_ID')
  })
})

describe('deposits', () => {
  test('credits the account and writes one credit ledger entry', async () => {
    const { id } = await ctx.createAccount()
    const { body } = await ctx.api().post(`/accounts/${id}/deposit`).send({ amount: 500 }).expect(200)

    expect(body).toMatchObject({ accountId: id, amount: 500, balance: 500 })
    const { rows } = await ctx.pool.query('SELECT direction, amount FROM ledger_entries WHERE account_id = $1', [id])
    expect(rows).toEqual([{ direction: 'credit', amount: 500 }])
  })

  test.each([[0], [-5], [1.5], ['100'], [null], [Number.MAX_SAFE_INTEGER + 1]])('rejects amount %p with 400', async amount => {
    const { id } = await ctx.createAccount()
    const { body } = await ctx.api().post(`/accounts/${id}/deposit`).send({ amount }).expect(400)
    expect(body.error.code).toBe('VALIDATION_ERROR')
    expect(await ctx.getBalance(id)).toBe(0)
  })

  test('rejects malformed JSON with 400', async () => {
    const { id } = await ctx.createAccount()
    const { body } = await ctx.api().post(`/accounts/${id}/deposit`).set('Content-Type', 'application/json').send('{"amount":').expect(400)
    expect(body.error.code).toBe('INVALID_JSON')
  })

  test('returns 404 when depositing into an unknown account', async () => {
    const { body } = await ctx.api().post('/accounts/424242/deposit').send({ amount: 100 }).expect(404)
    expect(body.error.code).toBe('ACCOUNT_NOT_FOUND')
  })

  test('refuses a deposit that would exceed the maximum balance', async () => {
    const { id } = await ctx.createFundedAccount(Number.MAX_SAFE_INTEGER)
    const { body } = await ctx.api().post(`/accounts/${id}/deposit`).send({ amount: 1 }).expect(422)
    expect(body.error.code).toBe('BALANCE_LIMIT_EXCEEDED')
    expect(await ctx.getBalance(id)).toBe(Number.MAX_SAFE_INTEGER)
  })
})

describe('ledger', () => {
  test('is append-only', async () => {
    await ctx.createFundedAccount(100)
    await expect(ctx.pool.query('UPDATE ledger_entries SET amount = 1')).rejects.toThrow(/append-only/)
    await expect(ctx.pool.query('DELETE FROM ledger_entries')).rejects.toThrow(/append-only/)
  })
})
