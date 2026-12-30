-- name: GetSlotForUpdate :one
SELECT * FROM giki_padel.paddle_slots
WHERE court_name = $1 AND slot_date = $2 AND start_time = $3
FOR UPDATE;

-- name: HasActiveBookingOnDate :one
SELECT EXISTS (
    SELECT 1
    FROM giki_padel.paddle_booking b
    JOIN giki_padel.paddle_slots s ON s.slot_id = b.paddle_slot_id
    WHERE b.user_id = $1 AND b.is_cancelled = FALSE AND s.slot_date = $2
);

-- name: CreateBooking :one
INSERT INTO giki_padel.paddle_booking (paddle_slot_id, user_id, ball_picker, payment)
VALUES ($1, $2, $3, sqlc.arg(payment_minor)::bigint / 100.0)
RETURNING booking_id,
    (created_at AT TIME ZONE current_setting('TimeZone'))::timestamptz AS booked_at;

-- name: MarkSlotBooked :exec
UPDATE giki_padel.paddle_slots SET availability_status = 'BOOKED'
WHERE slot_id = $1;

-- name: GetUserBookingForUpdate :one
SELECT b.paddle_slot_id, b.is_cancelled, (b.payment * 100)::bigint AS paid_minor,
    s.slot_date, s.start_time
FROM giki_padel.paddle_booking b
JOIN giki_padel.paddle_slots s ON s.slot_id = b.paddle_slot_id
WHERE b.booking_id = $1 AND b.user_id = $2
FOR UPDATE OF s, b;

-- name: CancelBooking :exec
UPDATE giki_padel.paddle_booking SET is_cancelled = TRUE
WHERE booking_id = $1;

-- name: MarkSlotFree :exec
UPDATE giki_padel.paddle_slots SET availability_status = 'FREE'
WHERE slot_id = $1;
