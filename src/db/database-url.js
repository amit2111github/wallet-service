const requireEnv = name => {
  const value = process.env[name]
  if (value) return value
  throw new Error(`${name} is not set. Copy .env.example to .env and fill in the values.`)
}

// Credentials come only from the environment (.env locally, compose in Docker).
// Encoding keeps passwords with characters like @ : / # working inside the URL.
const buildDatabaseUrl = ({ database }) => {
  const user = encodeURIComponent(requireEnv('POSTGRES_USER'))
  const password = encodeURIComponent(requireEnv('POSTGRES_PASSWORD'))
  const host = process.env.DB_HOST || 'localhost'
  const port = process.env.DB_PORT || process.env.POSTGRES_HOST_PORT || '5433'
  return `postgres://${user}:${password}@${host}:${port}/${encodeURIComponent(database)}`
}

const appDatabaseName = () => requireEnv('POSTGRES_DB')

module.exports = { buildDatabaseUrl, appDatabaseName }
