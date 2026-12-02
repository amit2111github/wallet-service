const toAccountResponse = ({ id, balance, createdAt, updatedAt }) => ({ id, balance, createdAt, updatedAt })

const toDepositResponse = ({ movement, account }) => ({
  movementId: movement.id,
  accountId: account.id,
  amount: movement.amount,
  balance: account.balance,
  createdAt: movement.createdAt
})

const toTransferResponse = ({ movement, sender, receiver }) => ({
  id: movement.id,
  fromAccountId: movement.fromAccountId,
  toAccountId: movement.toAccountId,
  amount: movement.amount,
  fromBalance: sender.balance,
  toBalance: receiver.balance,
  createdAt: movement.createdAt
})

module.exports = { toAccountResponse, toDepositResponse, toTransferResponse }
