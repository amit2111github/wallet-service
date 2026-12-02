const errorResponse = description => ({
  description,
  content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } }
})

const idempotencyHeader = { $ref: '#/components/parameters/IdempotencyKey' }
const replayedHeader = { "Idempotent-Replayed": { $ref: '#/components/headers/IdempotentReplayed' } }

const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Wallet Service',
    version: '1.0.0',
    description:
      'Accounts, deposits and transfers. All amounts are integer paise (1 rupee = 100 paise). ' +
      'Deposits and transfers accept an optional Idempotency-Key header.'
  },
  servers: [{ url: '/' }],
  tags: [{ name: 'Accounts' }, { name: 'Transfers' }, { name: 'Health' }],
  paths: {
    '/accounts': {
      post: {
        tags: ['Accounts'],
        summary: 'Create an account with a zero balance',
        responses: {
          201: { description: 'Account created', content: { 'application/json': { schema: { $ref: '#/components/schemas/Account' } } } }
        }
      }
    },
    '/accounts/{id}': {
      get: {
        tags: ['Accounts'],
        summary: 'Read an account and its balance',
        parameters: [{ $ref: '#/components/parameters/AccountId' }],
        responses: {
          200: { description: 'The account', content: { 'application/json': { schema: { $ref: '#/components/schemas/Account' } } } },
          400: errorResponse('Invalid account id'),
          404: errorResponse('Account not found')
        }
      }
    },
    '/accounts/{id}/deposit': {
      post: {
        tags: ['Accounts'],
        summary: 'Deposit into an account',
        parameters: [{ $ref: '#/components/parameters/AccountId' }, idempotencyHeader],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/DepositRequest' } } }
        },
        responses: {
          200: {
            description: 'Deposit applied (or replayed for a repeated Idempotency-Key)',
            headers: replayedHeader,
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Deposit' } } }
          },
          400: errorResponse('Invalid input'),
          404: errorResponse('Account not found'),
          422: errorResponse('Idempotency-Key reused with a different body, or balance limit exceeded')
        }
      }
    },
    '/transfers': {
      post: {
        tags: ['Transfers'],
        summary: 'Transfer money between two accounts',
        parameters: [idempotencyHeader],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/TransferRequest' } } }
        },
        responses: {
          201: {
            description: 'Transfer committed (or replayed for a repeated Idempotency-Key)',
            headers: replayedHeader,
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Transfer' } } }
          },
          400: errorResponse('Invalid input or self-transfer'),
          404: errorResponse('Account not found'),
          422: errorResponse('Insufficient funds, or Idempotency-Key reused with a different body')
        }
      }
    },
    '/health': {
      get: { tags: ['Health'], summary: 'Liveness and database check', responses: { 200: { description: 'Healthy' } } }
    }
  },
  components: {
    parameters: {
      AccountId: { name: 'id', in: 'path', required: true, schema: { type: 'integer', minimum: 1 }, example: 1 },
      IdempotencyKey: {
        name: 'Idempotency-Key',
        in: 'header',
        required: false,
        description: 'Unique key per logical operation. Retrying with the same key and body returns the original response.',
        schema: { type: 'string', minLength: 1, maxLength: 255 },
        example: 'b7c1e2f0-5d4a-4c2e-9a51-3c0e8f6f9a10'
      }
    },
    headers: {
      IdempotentReplayed: { description: '"true" when the response was replayed from a stored result', schema: { type: 'string' } }
    },
    schemas: {
      Account: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 1 },
          balance: { type: 'integer', description: 'Paise', example: 0 },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' }
        }
      },
      DepositRequest: {
        type: 'object',
        required: ['amount'],
        properties: { amount: { type: 'integer', minimum: 1, description: 'Paise', example: 10000 } }
      },
      Deposit: {
        type: 'object',
        properties: {
          movementId: { type: 'integer' },
          accountId: { type: 'integer' },
          amount: { type: 'integer' },
          balance: { type: 'integer', description: 'Balance after the deposit' },
          createdAt: { type: 'string', format: 'date-time' }
        }
      },
      TransferRequest: {
        type: 'object',
        required: ['fromAccountId', 'toAccountId', 'amount'],
        properties: {
          fromAccountId: { type: 'integer', minimum: 1, example: 1 },
          toAccountId: { type: 'integer', minimum: 1, example: 2 },
          amount: { type: 'integer', minimum: 1, description: 'Paise', example: 2500 }
        }
      },
      Transfer: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          fromAccountId: { type: 'integer' },
          toAccountId: { type: 'integer' },
          amount: { type: 'integer' },
          fromBalance: { type: 'integer', description: 'Sender balance after the transfer' },
          toBalance: { type: 'integer', description: 'Receiver balance after the transfer' },
          createdAt: { type: 'string', format: 'date-time' }
        }
      },
      Error: {
        type: 'object',
        properties: {
          error: {
            type: 'object',
            properties: {
              code: { type: 'string', example: 'INSUFFICIENT_FUNDS' },
              message: { type: 'string' },
              details: {}
            }
          }
        }
      }
    }
  }
}

module.exports = { openApiSpec }
