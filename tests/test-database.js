const { loadEnvFileIfPresent } = require('../src/load-env')
const { buildDatabaseUrl, appDatabaseName } = require('../src/db/database-url')

loadEnvFileIfPresent()
process.env.LOG_LEVEL = process.env.LOG_LEVEL || 'silent'

// A separate database next to the app's one (e.g. wallet_test), so tests never touch app data.
const TEST_DATABASE_URL = buildDatabaseUrl({ database: `${appDatabaseName()}_test` })

module.exports = { TEST_DATABASE_URL }
