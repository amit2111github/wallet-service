const { existsSync } = require('node:fs')
const path = require('node:path')

const ENV_FILE = path.resolve(__dirname, '../.env')

// For runs outside Docker. Variables already set in the environment take precedence;
// inside Docker the file is absent and compose supplies the values.
const loadEnvFileIfPresent = () => {
  if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE)
}

module.exports = { loadEnvFileIfPresent }
