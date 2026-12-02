# Wallet Service

A small wallet service in Node.js, Express and PostgreSQL. Accounts hold a balance in **integer paise** (`BIGINT`, never floats). It supports creating accounts, deposits, transfers and balance reads. Every money movement is written to an append-only ledger. Deposits and transfers accept an `Idempotency-Key` header, so a retried request never moves money twice.

## Before you start: create a `.env` file

All database credentials come from a `.env` file in the project root. There are no default passwords in the code or the compose file. Create it once from the template and fill in your own values:

```bash
cp .env.example .env
```

The template has no values. Open `.env` and fill in `POSTGRES_USER`, `POSTGRES_PASSWORD` and `POSTGRES_DB`. The rest are optional and fall back to their defaults when left blank.

> **Hint:** generate a strong password with `openssl rand -hex 16`.
>
> Postgres applies these credentials **only when its data volume is first created**. If you change them later, recreate the volume with `docker compose down -v`. This deletes all data.

`.env` is git-ignored; never commit it. If it is missing, `docker compose` stops with `POSTGRES_PASSWORD is not set - copy .env.example to .env`.

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `POSTGRES_USER` | yes | none | Database user, e.g. `wallet` |
| `POSTGRES_PASSWORD` | yes | none | Database password. Use `openssl rand -hex 16`. |
| `POSTGRES_DB` | yes | none | App database, e.g. `wallet`. Tests use `<POSTGRES_DB>_test`. |
| `POSTGRES_HOST_PORT` | no | `5433` | Host port for Postgres (bound to `127.0.0.1` only) |
| `API_PORT` | no | `3000` | Host port for the API |
| `LOG_LEVEL` | no | `info` | `info`, `error` or `silent` |
| `DB_POOL_MAX` | no | `10` | Max database connections |

## Quick start

```bash
docker compose up
```

- API: http://localhost:3000
- Swagger UI: http://localhost:3000/docs (raw spec at `/openapi.json`)

Migrations run on startup. Data lives in the `pgdata` Docker volume, so it survives restarts and `docker compose down`. Only `docker compose down -v` deletes it.

Postgres is published on `127.0.0.1:5433` only. You can reach it from your own machine, but not from the network. Port 5433 avoids a clash with a local Postgres on 5432.

## Run the tests

```bash
docker compose run --rm test
```

This builds the test image, waits for Postgres and runs the Jest suite against a real database called `<POSTGRES_DB>_test`. The suite creates that database if it does not exist, so it never touches the app's data.

To run the tests on your machine instead (Node 20.12+). `npm test` and `npm start` read `.env` automatically:

```bash
docker compose up -d db
npm install
npm test
```

## API

| Method | Path | Body | Success |
|---|---|---|---|
| `POST` | `/accounts` | none | `201` `{ id, balance: 0, ... }` |
| `GET` | `/accounts/:id` | none | `200` `{ id, balance, ... }` |
| `POST` | `/accounts/:id/deposit` | `{ "amount": 10000 }` | `200` `{ movementId, accountId, amount, balance }` |
| `POST` | `/transfers` | `{ "fromAccountId": 1, "toAccountId": 2, "amount": 2500 }` | `201` `{ id, fromAccountId, toAccountId, amount, fromBalance, toBalance }` |
| `GET` | `/health` | none | `200` |

All amounts are positive integers in paise (₹100.00 = `10000`).

Every error has the same shape:

```json
{ "error": { "code": "INSUFFICIENT_FUNDS", "message": "Account 1 has insufficient funds", "details": { "accountId": 1, "balance": 1000, "amount": 1001 } } }
```

| Status | Codes |
|---|---|
| `400` | `VALIDATION_ERROR`, `INVALID_ACCOUNT_ID`, `SELF_TRANSFER`, `INVALID_JSON`, `INVALID_IDEMPOTENCY_KEY` |
| `404` | `ACCOUNT_NOT_FOUND`, `ROUTE_NOT_FOUND` |
| `422` | `INSUFFICIENT_FUNDS`, `IDEMPOTENCY_KEY_REUSED`, `BALANCE_LIMIT_EXCEEDED` |

Example:

```bash
curl -X POST localhost:3000/accounts
curl -X POST localhost:3000/accounts/1/deposit -H 'Content-Type: application/json' -H 'Idempotency-Key: dep-1' -d '{"amount":10000}'
curl -X POST localhost:3000/accounts
curl -X POST localhost:3000/transfers -H 'Content-Type: application/json' -H 'Idempotency-Key: tx-1' -d '{"fromAccountId":1,"toAccountId":2,"amount":2500}'
curl localhost:3000/accounts/1
```

## Project layout

```text
src/
  server.js                 start-up: load .env, migrations, listen, graceful shutdown
  load-env.js               reads .env when running outside Docker
  config.js                 port, pool size and database URL from the environment
  app.js                    Express app wiring (takes the db pool, so tests inject their own)
  routes/                   thin HTTP handlers: read the request, call a service, send the response
  services/                 business rules: deposits, transfers, idempotency, response mappers
  validators/               request validation
  db/
    database-url.js         builds the connection URL from POSTGRES_* variables
    pool.js                 pg pool (BIGINT parsed to number)
    transaction.js          withTransaction helper
    migrate.js              migration runner (advisory-locked)
    repositories/           SQL for accounts, ledger, idempotency keys
  middlewares/              trace id, request logging, error handling
  errors/                   typed application errors
  docs/openapi.js           OpenAPI spec served by Swagger UI
migrations/                 plain SQL, applied in filename order
tests/                      Jest + Supertest against real Postgres
```

## Design

### Data model

- `accounts`: `balance BIGINT` with `CHECK (balance >= 0)` as the last line of defence, and `CHECK (balance <= 2^53 - 1)` so every balance fits in a JSON number without losing precision.
- `movements`: one row per business event (a deposit or a transfer).
- `ledger_entries`: one `credit` row per deposit, and one `debit` plus one `credit` row per transfer, all linked to the movement. A trigger rejects any `UPDATE` or `DELETE`, so the ledger is append-only.
- `account_reconciliation` (view): each account's stored balance next to the balance derived from its ledger (credits minus debits). The two must always be equal.

### Locking

Each transfer is one database transaction:

1. `BEGIN`
2. (If an `Idempotency-Key` was sent, claim it. See below.)
3. `SELECT ... FOR UPDATE` on both account rows, **always lowest id first**.
4. Read the sender's balance (now under lock) and refuse with `422` if it is lower than the amount.
5. Debit the sender, credit the receiver, insert the movement and its two ledger entries.
6. `COMMIT`

Why lock in id order: if transfer A→B locked A first and a simultaneous B→A locked B first, each would wait on the other forever (a deadlock). Because both always take the lower id first, the second transfer simply queues behind the first.

Why check the balance after locking: the balance read under `FOR UPDATE` cannot change until we commit, so two concurrent transfers can never both spend the same money. Postgres's default `READ COMMITTED` isolation is enough here, because a locked read always returns the latest committed row.

A deposit locks its single account and writes its ledger entry in the same way.

### Idempotency

`idempotency_keys` stores `key` (primary key), `request_hash` and the response (`status` plus a JSONB body). The key is written **in the same transaction** as the money movement:

1. `INSERT ... ON CONFLICT (key) DO NOTHING` claims the key first.
   - If another request holding the same key is still running, Postgres makes this insert **wait** until that request commits or rolls back. Two parallel retries therefore can never both move money.
2. If the claim succeeded: move the money, store the response on the key row, then commit. The key, the money and the response commit together or not at all.
3. If the key already existed: compare the stored hash with this request's hash.
   - Same hash: return the stored response with `Idempotent-Replayed: true`, and no money moves.
   - Different hash: `422 IDEMPOTENCY_KEY_REUSED`.

The hash is SHA-256 of the operation name, the path parameters and the JSON body with its keys sorted, so key order does not matter. Because the operation name is included, a key used for a deposit cannot be replayed against a transfer.

A request that **fails** (for example insufficient funds) rolls back its whole transaction, key included. Retrying with the same key is therefore evaluated again, so a transfer refused for low funds can succeed after a top-up. This was a deliberate choice; see below.

### What the tests cover

- A successful transfer, with exact debit and credit ledger rows and a reconciled ledger.
- A transfer refused for insufficient funds, with balances and the movement count unchanged.
- An idempotent retry that moves money once. Also ten parallel requests with one key, key reuse with a different body (`422`), and cross-endpoint key reuse.
- Concurrency: 50 parallel transfers in both directions between two accounts. The test checks that no request returns `500` or deadlocks, every refusal is `INSUFFICIENT_FUNDS`, no balance goes negative, the total is unchanged, every balance matches its ledger, and transfer debits equal transfer credits.
- Validation (`400`), unknown accounts (`404`), self-transfer, the balance ceiling and the append-only trigger.

## What I'd change with more time

- **Store failed responses for idempotency too.** Write the key and the error response in a savepoint, so a retried `422` replays the same error (as Stripe does) instead of being evaluated again. Today's behaviour is safe, but it is a product decision worth making explicitly.
- **Expire idempotency keys** (for example after 24 hours) with a cleanup job, and scope keys per client once there is authentication.
- **Authentication and authorisation:** today anyone can move money between any accounts.
- **Double-entry against system accounts:** model deposits as a transfer from an external "cash" account, so the whole ledger always sums to zero.
- **Retry on serialisation and deadlock errors** (`40001`, `40P01`) with backoff. Ordered locking should make them impossible today, but the safety net is cheap.
- **Pagination and history endpoints** (`GET /accounts/:id/ledger`), plus a scheduled reconciliation job that alerts when `account_reconciliation` shows a mismatch.
- **Use UUIDs or ULIDs for public ids** instead of sequential integers, so ids do not reveal how many accounts exist.
- **Operations:** structured logs to a collector, metrics (latency, lock wait time, `422` rate), rate limiting, a migration tool with down-migrations, and CI running the Docker test command.
- **Property-based tests** that generate random transfer interleavings, instead of one fixed concurrency scenario.
