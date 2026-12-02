-- All money amounts are integer paise stored as BIGINT. Never floats.

CREATE TABLE accounts (
  id          BIGSERIAL PRIMARY KEY,
  balance     BIGINT      NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT accounts_balance_non_negative CHECK (balance >= 0),
  -- Keeps every balance representable as a JSON number without precision loss (2^53 - 1).
  CONSTRAINT accounts_balance_max CHECK (balance <= 9007199254740991)
);

-- One row per business event (a deposit or a transfer). Ledger entries hang off it.
CREATE TABLE movements (
  id               BIGSERIAL PRIMARY KEY,
  kind             TEXT        NOT NULL,
  from_account_id  BIGINT      REFERENCES accounts (id),
  to_account_id    BIGINT      NOT NULL REFERENCES accounts (id),
  amount           BIGINT      NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT movements_amount_positive CHECK (amount > 0),
  CONSTRAINT movements_kind_shape CHECK (
    (kind = 'deposit' AND from_account_id IS NULL)
    OR (kind = 'transfer' AND from_account_id IS NOT NULL AND from_account_id <> to_account_id)
  )
);

CREATE TABLE ledger_entries (
  id           BIGSERIAL PRIMARY KEY,
  movement_id  BIGINT      NOT NULL REFERENCES movements (id),
  account_id   BIGINT      NOT NULL REFERENCES accounts (id),
  direction    TEXT        NOT NULL,
  amount       BIGINT      NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ledger_entries_direction CHECK (direction IN ('debit', 'credit')),
  CONSTRAINT ledger_entries_amount_positive CHECK (amount > 0)
);

CREATE INDEX ledger_entries_account_id_idx ON ledger_entries (account_id);
CREATE INDEX ledger_entries_movement_id_idx ON ledger_entries (movement_id);

-- Money history is append-only: refuse any UPDATE or DELETE on it.
CREATE FUNCTION reject_append_only_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER ledger_entries_append_only
  BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION reject_append_only_mutation();

CREATE TRIGGER movements_append_only
  BEFORE UPDATE OR DELETE ON movements
  FOR EACH ROW EXECUTE FUNCTION reject_append_only_mutation();

CREATE TABLE idempotency_keys (
  key              TEXT PRIMARY KEY,
  request_hash     TEXT        NOT NULL,
  response_status  INTEGER,
  response_body    JSONB,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Balance on the account row next to the balance derived from the ledger.
CREATE VIEW account_reconciliation AS
SELECT
  a.id AS account_id,
  a.balance,
  COALESCE(SUM(CASE WHEN le.direction = 'credit' THEN le.amount ELSE -le.amount END), 0)::BIGINT AS ledger_balance
FROM accounts a
LEFT JOIN ledger_entries le ON le.account_id = a.id
GROUP BY a.id, a.balance;
