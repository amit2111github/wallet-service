const { Client } = require('pg')
const { TEST_DATABASE_URL } = require('./test-database')
const { createPool } = require('../src/db/pool')
const { runMigrations } = require('../src/db/migrate')

// Creates the test database on first run, so tests never touch the app's own database.
const ensureDatabaseExists = async () => {
  const url = new URL(TEST_DATABASE_URL)
  const databaseName = url.pathname.slice(1)
  const adminClient = new Client({ connectionString: Object.assign(new URL(url), { pathname: '/postgres' }).toString() })
  await adminClient.connect()
  try {
    const { rowCount } = await adminClient.query('SELECT 1 FROM pg_database WHERE datname = $1', [databaseName])
    if (rowCount === 0) await adminClient.query(`CREATE DATABASE "${databaseName.replace(/"/g, '""')}"`)
  } finally {
    await adminClient.end()
  }
}

module.exports = async () => {
  await ensureDatabaseExists()
  const pool = createPool({ connectionString: TEST_DATABASE_URL, max: 1 })
  try {
    await runMigrations(pool)
  } finally {
    await pool.end()
  }
}
