const sendOperationResult = (res, { status, body, replayed }) =>
  res.status(status).set('Idempotent-Replayed', String(replayed)).json(body)

module.exports = { sendOperationResult }
