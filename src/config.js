const { buildDatabaseUrl, appDatabaseName } = require('./db/database-url')

const readPositiveInt = ({ name, fallback }) => {
  const raw = process.env[name]
  if (raw === undefined || raw === '') return fallback
  const parsed = Number(raw)
  if (!Number.isInteger(parsed) || parsed <= 0) throw new Error(`${name} must be a positive integer`)
  return parsed
}

const loadConfig = () => ({
  port: readPositiveInt({ name: 'PORT', fallback: 3000 }),
  databaseUrl: buildDatabaseUrl({ database: appDatabaseName() }),
  dbPoolMax: readPositiveInt({ name: 'DB_POOL_MAX', fallback: 10 })
})

module.exports = { loadConfig }
