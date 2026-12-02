const { createHash } = require('node:crypto')

const isPlainObject = value => typeof value === 'object' && value !== null && !Array.isArray(value)

// Key order must not change the hash: {"a":1,"b":2} and {"b":2,"a":1} are the same request.
const canonicalize = value => {
  if (Array.isArray(value)) return value.map(canonicalize)
  if (!isPlainObject(value)) return value
  return Object.keys(value)
    .sort()
    .reduce((acc, key) => ({ ...acc, [key]: canonicalize(value[key]) }), {})
}

const hashRequest = request => createHash('sha256').update(JSON.stringify(canonicalize(request))).digest('hex')

module.exports = { hashRequest }
