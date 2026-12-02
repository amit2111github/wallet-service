const { createTestContext } = require('./helpers')

const ctx = createTestContext()

beforeEach(() => ctx.resetDatabase())
afterAll(() => ctx.close())

describe('idempotency', () => {
  test('a retried transfer with the same key moves money only once', async () => {
    const sender = await ctx.createFundedAccount(10000)
    const receiver = await ctx.createAccount()
    const request = { fromAccountId: sender.id, toAccountId: receiver.id, amount: 1500, idempotencyKey: 'transfer-retry-1' }

    const first = await ctx.transfer(request).expect(201)
    const retry = await ctx.transfer(request).expect(201)

    expect(first.headers['idempotent-replayed']).toBe('false')
    expect(retry.headers['idempotent-replayed']).toBe('true')
    expect(retry.body).toEqual(first.body)
    expect(await ctx.getBalance(sender.id)).toBe(8500)
    expect(await ctx.getBalance(receiver.id)).toBe(1500)
    expect(await ctx.countMovements()).toBe(2) // one deposit + one transfer
  })

  test('parallel requests with the same key move money only once', async () => {
    const sender = await ctx.createFundedAccount(10000)
    const receiver = await ctx.createAccount()
    const request = { fromAccountId: sender.id, toAccountId: receiver.id, amount: 100, idempotencyKey: 'parallel-key' }

    const responses = await Promise.all(Array.from({ length: 10 }, () => ctx.transfer(request)))

    expect(responses.map(({ status }) => status)).toEqual(Array(10).fill(201))
    expect(new Set(responses.map(({ body }) => body.id)).size).toBe(1)
    expect(responses.filter(({ headers }) => headers['idempotent-replayed'] === 'false')).toHaveLength(1)
    expect(await ctx.getBalance(sender.id)).toBe(9900)
  })

  test('a reused key with a different body is rejected with 422', async () => {
    const sender = await ctx.createFundedAccount(10000)
    const receiver = await ctx.createAccount()
    const idempotencyKey = 'reused-key'

    await ctx.transfer({ fromAccountId: sender.id, toAccountId: receiver.id, amount: 100, idempotencyKey }).expect(201)
    const { body } = await ctx.transfer({ fromAccountId: sender.id, toAccountId: receiver.id, amount: 200, idempotencyKey }).expect(422)

    expect(body.error.code).toBe('IDEMPOTENCY_KEY_REUSED')
    expect(await ctx.getBalance(sender.id)).toBe(9900)
  })

  test('a key used for a deposit cannot be replayed against a transfer', async () => {
    const account = await ctx.createAccount()
    const other = await ctx.createAccount()
    await ctx.api().post(`/accounts/${account.id}/deposit`).set('Idempotency-Key', 'shared').send({ amount: 100 }).expect(200)

    const { body } = await ctx.transfer({ fromAccountId: account.id, toAccountId: other.id, amount: 100, idempotencyKey: 'shared' }).expect(422)
    expect(body.error.code).toBe('IDEMPOTENCY_KEY_REUSED')
  })

  test('a retried deposit with the same key credits only once', async () => {
    const { id } = await ctx.createAccount()
    const deposit = () => ctx.api().post(`/accounts/${id}/deposit`).set('Idempotency-Key', 'deposit-1').send({ amount: 700 })

    const first = await deposit().expect(200)
    const retry = await deposit().expect(200)

    expect(retry.body).toEqual(first.body)
    expect(await ctx.getBalance(id)).toBe(700)
  })

  test('a failed request does not consume its key', async () => {
    const sender = await ctx.createFundedAccount(100)
    const receiver = await ctx.createAccount()
    const request = { fromAccountId: sender.id, toAccountId: receiver.id, amount: 500, idempotencyKey: 'retry-after-topup' }

    await ctx.transfer(request).expect(422)
    await ctx.api().post(`/accounts/${sender.id}/deposit`).send({ amount: 400 }).expect(200)
    await ctx.transfer(request).expect(201)

    expect(await ctx.getBalance(receiver.id)).toBe(500)
  })
})
