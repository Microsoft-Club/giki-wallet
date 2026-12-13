-- name: GetSlotsWithBookingsForRange :many
SELECT
    s.slot_id,
    s.slot_date,
    s.start_time,
    s.end_time,
    s.availability_status,
    b.booking_id,
    b.user_id,
    u.name            AS user_name,
    u.email           AS user_email,
    b.ball_picker,
    COALESCE(b.payment::text, '')::text AS payment,
    b.society_name,
    b.created_at      AS booked_at
FROM giki_padel.paddle_slots s
LEFT JOIN giki_padel.paddle_booking b
       ON b.paddle_slot_id = s.slot_id
      AND b.is_cancelled = FALSE
LEFT JOIN giki_wallet.users u ON u.id = b.user_id
WHERE s.slot_date >= sqlc.arg('start_date')::date
  AND s.slot_date <= sqlc.arg('end_date')::date
ORDER BY s.slot_date, s.start_time;

-- name: LockBookingForCancellation :one
SELECT b.user_id, b.paddle_slot_id, b.is_cancelled,
       (b.payment * 100)::bigint AS paid_minor,
       s.availability_status,
       ((s.slot_date + s.start_time) > timezone(sqlc.arg(zone_name)::text, clock_timestamp()))::boolean AS upcoming
FROM giki_padel.paddle_booking b
JOIN giki_padel.paddle_slots s ON s.slot_id = b.paddle_slot_id
WHERE b.booking_id = sqlc.arg(booking_id)
FOR UPDATE OF s, b;

-- name: LockActiveAdmin :one
SELECT id FROM giki_wallet.users
WHERE id = $1 AND is_active AND is_verified AND user_type = $2
FOR SHARE;

-- name: CancelBooking :execrows
UPDATE giki_padel.paddle_booking SET is_cancelled = true
WHERE booking_id = $1 AND NOT is_cancelled;

-- name: ReleaseSlot :execrows
UPDATE giki_padel.paddle_slots s SET availability_status = 'FREE'
WHERE s.slot_id = $1 AND s.availability_status = 'BOOKED'
  AND NOT EXISTS (
    SELECT 1 FROM giki_padel.paddle_booking b
    WHERE b.paddle_slot_id = s.slot_id AND NOT b.is_cancelled
  );
