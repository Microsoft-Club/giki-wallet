-- name: CreateWallet :one
INSERT INTO giki_wallet.wallets (user_id, name, type, status)
VALUES ($1, COALESCE(NULLIF($2, ''), 'Personal Wallet'), $3, $4)
RETURNING *;

-- name: GetOrCreateWalletAtomic :one
INSERT INTO giki_wallet.wallets (user_id, name, type, status)
VALUES ($1, COALESCE(NULLIF($2, ''), 'Personal Wallet'), $3, $4)
ON CONFLICT (user_id) WHERE type = 'PERSONAL'
DO UPDATE SET status = wallets.status
RETURNING *;

-- name: GetWallet :one
SELECT * FROM giki_wallet.wallets
WHERE user_id = $1;

-- name: GetWalletForUpdate :one

SELECT * FROM giki_wallet.wallets
WHERE id = $1
    FOR NO KEY UPDATE;

-- name: GetTransactionHeaderByTypeAndRef :one
SELECT * FROM giki_wallet.transactions
WHERE type = $1 AND reference_id = $2;

-- name: CreateTransactionHeader :one
INSERT INTO giki_wallet.transactions(type, reference_id, description, tag)
VALUES ($1, $2, $3, sqlc.arg(tag)::varchar)
RETURNING id, created_at;

-- name: GetPadelCharge :one
SELECT debit.wallet_id AS personal_id, credit.wallet_id AS revenue_id
FROM giki_wallet.transactions t
JOIN giki_wallet.ledger debit ON debit.transaction_id = t.id
JOIN giki_wallet.wallets payer ON payer.id = debit.wallet_id
JOIN giki_wallet.ledger credit ON credit.transaction_id = t.id
JOIN giki_wallet.wallets revenue ON revenue.id = credit.wallet_id
WHERE t.tag = 'PADDLE' AND t.type = 'PADEL_BOOKING'
  AND t.reference_id = sqlc.arg(reference_id)
  AND payer.user_id = sqlc.arg(owner_id)::uuid AND payer.type = 'PERSONAL'
  AND revenue.type = 'SYS_REVENUE' AND revenue.user_id IS NULL
  AND credit.amount = sqlc.arg(paid_minor)::bigint AND debit.amount = -credit.amount
  AND (SELECT count(*) FROM giki_wallet.ledger WHERE transaction_id = t.id) = 2
  AND NOT EXISTS (SELECT 1 FROM giki_wallet.transactions refund
                  WHERE refund.reference_id = t.reference_id AND refund.type = 'REFUND')
FOR UPDATE OF t;



-- name: CreateLedgerEntry :one

INSERT INTO giki_wallet.ledger (wallet_id, amount, transaction_id, balance_after, row_hash)
VALUES ($1, $2, $3, $4, $5)
RETURNING *;

-- name: GetWalletBalanceSnapshot :one
SELECT balance_after
FROM giki_wallet.ledger
WHERE wallet_id = $1
ORDER BY created_at DESC, id DESC
LIMIT 1;

-- name: GetLastLedgerHash :one
SELECT row_hash
FROM giki_wallet.ledger
WHERE wallet_id = $1
ORDER BY created_at DESC, id DESC
LIMIT 1;

-- name: GetLedgerEntriesByReference :many
SELECT
    l.id, l.amount, l.balance_after, l.created_at,
    t.type, t.reference_id, t.description
FROM giki_wallet.ledger l
         JOIN giki_wallet.transactions t ON l.transaction_id = t.id
WHERE t.reference_id = $1;

-- name: GetSystemWalletByName :one
SELECT * FROM giki_wallet.wallets
WHERE name = $1
  AND type = $2
LIMIT 1;

-- name: GetOrCreateSystemWalletAtomic :one
INSERT INTO giki_wallet.wallets (user_id, name, type, status)
VALUES ($1, $2, $3, $4)
ON CONFLICT (name, type) 
WHERE type IN ('SYS_REVENUE', 'SYS_LIABILITY')
DO UPDATE SET status = wallets.status
RETURNING *;

-- name: GetLedgerEntriesByWallet :many
SELECT
    l.id, l.amount, l.balance_after, l.created_at, COUNT(*) OVER() as total_count,
    t.type, t.reference_id, t.description, t.tag
FROM giki_wallet.ledger l
         JOIN giki_wallet.transactions t ON l.transaction_id = t.id
WHERE l.wallet_id = $1
ORDER BY l.created_at DESC, l.id DESC
LIMIT $2 OFFSET $3;

-- name: GetPadelBookingsForHistory :many
SELECT
    b.booking_id, s.slot_date, s.start_time, s.end_time, b.ball_picker, b.is_cancelled,
    EXISTS (
        SELECT 1 FROM giki_wallet.transactions t
        WHERE t.reference_id = b.booking_id::text
          AND t.type IN ('REFUND', 'PADEL_REFUND', 'PADEL_ADMIN_REFUND')
          AND t.tag = 'PADDLE'
    ) AS is_refunded,
    EXISTS (
        SELECT 1 FROM giki_wallet.system_audit_logs a
        WHERE a.target_id = b.booking_id
          AND a.action = 'ADMIN_CANCEL_PADEL_BOOKING'
          AND a.status = 'SUCCESS'
    ) AS cancelled_by_admin
FROM giki_padel.paddle_booking b
JOIN giki_padel.paddle_slots s ON s.slot_id = b.paddle_slot_id
WHERE b.user_id = sqlc.arg(user_id)
  AND b.booking_id = ANY(sqlc.arg(booking_ids)::uuid[]);

-- name: GetAdminRevenueTransactions :many
SELECT
    l.id,
    l.amount,
    l.created_at,
    l.balance_after,
    t.type,
    t.description,
    t.reference_id,

    u.name as user_name,
    u.email as user_email,
    COUNT(*) OVER() as total_count
FROM giki_wallet.ledger l
JOIN giki_wallet.transactions t ON l.transaction_id = t.id
LEFT JOIN giki_wallet.ledger other_side ON t.id = other_side.transaction_id AND other_side.id != l.id
LEFT JOIN giki_wallet.wallets w ON other_side.wallet_id = w.id
LEFT JOIN giki_wallet.users u ON w.user_id = u.id
WHERE l.wallet_id = $1
  AND l.created_at >= sqlc.arg('start_date')
  AND l.created_at <= sqlc.arg('end_date')
  AND (
      sqlc.arg('search')::text = '' OR
      u.name ILIKE '%' || sqlc.arg('search')::text || '%' OR
      u.email ILIKE '%' || sqlc.arg('search')::text || '%' OR
      t.reference_id ILIKE '%' || sqlc.arg('search')::text || '%'
  )
ORDER BY l.created_at DESC
LIMIT $2 OFFSET $3;

-- name: GetWeeklyWalletStats :one
SELECT
    COALESCE(SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END), 0)::BIGINT as total_income,
    COALESCE(SUM(CASE WHEN amount < 0 THEN amount ELSE 0 END), 0)::BIGINT as total_refunds,
    COUNT(*) as transaction_count
FROM giki_wallet.ledger
WHERE wallet_id = $1
  AND created_at >= sqlc.arg('start_date')
  AND created_at <= sqlc.arg('end_date');
