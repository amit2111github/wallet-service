const MOVEMENT_COLUMNS =
  'id, kind, from_account_id AS "fromAccountId", to_account_id AS "toAccountId", amount, created_at AS "createdAt"'

const insertMovement = async (db, { kind, fromAccountId, toAccountId, amount }) => {
  const { rows } = await db.query(
    `INSERT INTO movements (kind, from_account_id, to_account_id, amount)
     VALUES ($1, $2, $3, $4)
     RETURNING ${MOVEMENT_COLUMNS}`,
    [kind, fromAccountId, toAccountId, amount]
  )
  return rows[0]
}

const COLUMNS_PER_ENTRY = 4

const toPlaceholders = rowIndex => {
  const base = rowIndex * COLUMNS_PER_ENTRY
  return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4})`
}

const insertLedgerEntries = async (db, entries) => {
  const placeholders = entries.map((_, index) => toPlaceholders(index)).join(', ')
  const values = entries.flatMap(({ movementId, accountId, direction, amount }) => [movementId, accountId, direction, amount])
  await db.query(`INSERT INTO ledger_entries (movement_id, account_id, direction, amount) VALUES ${placeholders}`, values)
}

module.exports = { insertMovement, insertLedgerEntries }
