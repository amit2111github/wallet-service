const { readdir, readFile } = require('node:fs/promises')
const path = require('node:path')
const { logger, errorFields } = require('../utils/logger')

const MIGRATIONS_DIR = path.resolve(__dirname, '../../migrations')
const MIGRATION_LOCK_ID = 7340211

const ensureMigrationsTable = client =>
  client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version     TEXT PRIMARY KEY,
      applied_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    )`)

const listMigrationFiles = async () => (await readdir(MIGRATIONS_DIR)).filter(file => file.endsWith('.sql')).sort()

const listAppliedVersions = async client => {
  const { rows } = await client.query('SELECT version FROM schema_migrations')
  return new Set(rows.map(({ version }) => version))
}

const applyMigration = async ({ client, file }) => {
  const sql = await readFile(path.join(MIGRATIONS_DIR, file), 'utf8')
  await client.query('BEGIN')
  try {
    await client.query(sql)
    await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [file])
    await client.query('COMMIT')
    logger.info({ checkpoint: 'migration-applied', version: file })
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  }
}

// If unlocking fails, destroy the connection: closing the session drops the advisory lock.
const releaseMigrationLock = async client => {
  try {
    await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_ID])
    client.release()
  } catch (err) {
    logger.error({ fn: 'releaseMigrationLock', module: 'db/migrate', ...errorFields(err) })
    client.release(err)
  }
}

// The advisory lock makes concurrent starts (several replicas, or tests) apply migrations once.
const runMigrations = async pool => {
  const client = await pool.connect()
  try {
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_ID])
    await ensureMigrationsTable(client)
    const applied = await listAppliedVersions(client)
    const pending = (await listMigrationFiles()).filter(file => !applied.has(file))
    for (const file of pending) {
      await applyMigration({ client, file })
    }
    logger.info({ checkpoint: 'migrations-complete', applied: pending.length })
  } catch (err) {
    logger.error({ fn: 'runMigrations', module: 'db/migrate', ...errorFields(err) })
    throw err
  } finally {
    await releaseMigrationLock(client)
  }
}

module.exports = { runMigrations }
