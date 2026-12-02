const { Router } = require('express')
const { sendOperationResult } = require('./send-operation-result')

const createAccountRoutes = ({ accountService }) => {
  const router = Router()

  router.post('/', async (req, res) => {
    const account = await accountService.createAccount()
    res.status(201).json(account)
  })

  router.get('/:id', async (req, res) => {
    const account = await accountService.getAccount({ accountId: req.params.id })
    res.json(account)
  })

  router.post('/:id/deposit', async (req, res) => {
    const result = await accountService.deposit({
      accountId: req.params.id,
      body: req.body,
      idempotencyKey: req.get('Idempotency-Key')
    })
    sendOperationResult(res, result)
  })

  return router
}

module.exports = { createAccountRoutes }
