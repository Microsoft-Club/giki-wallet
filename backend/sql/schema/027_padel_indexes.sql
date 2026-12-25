-- +goose Up
CREATE INDEX IF NOT EXISTS idx_paddle_slots_date_start
    ON giki_padel.paddle_slots (slot_date, start_time);

-- A slot can have only ONE active (non-cancelled) booking
CREATE UNIQUE INDEX IF NOT EXISTS uq_paddle_booking_active_slot
    ON giki_padel.paddle_booking (paddle_slot_id)
    WHERE is_cancelled = FALSE;

-- +goose Down
DROP INDEX IF EXISTS giki_padel.uq_paddle_booking_active_slot;
DROP INDEX IF EXISTS giki_padel.idx_paddle_slots_date_start;
