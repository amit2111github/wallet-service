const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://wallet:wallet@localhost:5433/wallet_test'

process.env.LOG_LEVEL = process.env.LOG_LEVEL || 'silent'

module.exports = { TEST_DATABASE_URL }
