const ACCOUNT_COLUMNS = 'id, balance, created_at AS "createdAt", updated_at AS "updatedAt"'

const firstOrNull = ({ rows }) => rows[0] ?? null

const insertAccount = async db => {
  const { rows } = await db.query(`INSERT INTO accounts DEFAULT VALUES RETURNING ${ACCOUNT_COLUMNS}`)
  return rows[0]
}

const findAccountById = async (db, accountId) =>
  firstOrNull(await db.query(`SELECT ${ACCOUNT_COLUMNS} FROM accounts WHERE id = $1`, [accountId]))

// Row lock held until the surrounding transaction ends. Must run on a transaction client.
const lockAccountById = async (db, accountId) =>
  firstOrNull(await db.query(`SELECT ${ACCOUNT_COLUMNS} FROM accounts WHERE id = $1 FOR UPDATE`, [accountId]))

const applyBalanceChange = async (db, { accountId, delta }) => {
  const { rows } = await db.query(
    `UPDATE accounts SET balance = balance + $2, updated_at = now() WHERE id = $1 RETURNING ${ACCOUNT_COLUMNS}`,
    [accountId, delta]
  )
  return rows[0]
}

module.exports = { insertAccount, findAccountById, lockAccountById, applyBalanceChange }
