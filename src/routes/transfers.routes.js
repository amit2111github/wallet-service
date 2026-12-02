const { Router } = require('express')
const { sendOperationResult } = require('./send-operation-result')

const createTransferRoutes = ({ transferService }) => {
  const router = Router()

  router.post('/', async (req, res) => {
    const result = await transferService.createTransfer({ body: req.body, idempotencyKey: req.get('Idempotency-Key') })
    sendOperationResult(res, result)
  })

  return router
}

module.exports = { createTransferRoutes }
