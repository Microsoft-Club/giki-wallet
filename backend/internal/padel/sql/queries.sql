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
    b.payment::text   AS payment,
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
