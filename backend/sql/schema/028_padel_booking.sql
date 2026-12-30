-- +goose Up
-- 027 is skipped on purpose: it was used by the reverted 027_padel_indexes.sql.

ALTER TABLE giki_padel.paddle_slots
    ADD COLUMN court_name VARCHAR(50) NOT NULL DEFAULT 'Court 1';

-- A court has only one slot at a given time
CREATE UNIQUE INDEX uq_paddle_slots_court_date_start
    ON giki_padel.paddle_slots (court_name, slot_date, start_time);

-- A slot can have only ONE active (non-cancelled) booking
CREATE UNIQUE INDEX IF NOT EXISTS uq_paddle_booking_active_slot
    ON giki_padel.paddle_booking (paddle_slot_id)
    WHERE is_cancelled = FALSE;

-- One-booking-per-day check
CREATE INDEX idx_paddle_booking_active_user
    ON giki_padel.paddle_booking (user_id)
    WHERE is_cancelled = FALSE;

INSERT INTO giki_wallet.system_configs (key, value, description) VALUES
    ('PADEL_SLOT_PRICE_PAISA', '50000', 'Price of a 1-hour padel slot, in Paisas (50000 = 500 G-Bux)'),
    ('PADEL_BALL_PICKER_FEE_PAISA', '0', 'Padel ball picker add-on fee, in Paisas (10000 = 100 G-Bux, 0 = free)')
ON CONFLICT (key) DO NOTHING;

-- +goose Down
DELETE FROM giki_wallet.system_configs
WHERE key IN ('PADEL_SLOT_PRICE_PAISA', 'PADEL_BALL_PICKER_FEE_PAISA');
DROP INDEX IF EXISTS giki_padel.idx_paddle_booking_active_user;
DROP INDEX IF EXISTS giki_padel.uq_paddle_booking_active_slot;
DROP INDEX IF EXISTS giki_padel.uq_paddle_slots_court_date_start;
ALTER TABLE giki_padel.paddle_slots DROP COLUMN IF EXISTS court_name;
