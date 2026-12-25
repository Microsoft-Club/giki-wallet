// PLACEHOLDER with the same shape sqlc generates.
// Run `make sqlc-generate` in /backend to replace this folder with the real output.
// source: queries.sql

package padel_db

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
)

const getSlotsWithBookingsForRange = `-- name: GetSlotsWithBookingsForRange :many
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
WHERE s.slot_date >= $1::date
  AND s.slot_date <= $2::date
ORDER BY s.slot_date, s.start_time
`

type GetSlotsWithBookingsForRangeParams struct {
	StartDate pgtype.Date `json:"start_date"`
	EndDate   pgtype.Date `json:"end_date"`
}

type GetSlotsWithBookingsForRangeRow struct {
	SlotID             uuid.UUID        `json:"slot_id"`
	SlotDate           pgtype.Date      `json:"slot_date"`
	StartTime          pgtype.Time      `json:"start_time"`
	EndTime            pgtype.Time      `json:"end_time"`
	AvailabilityStatus string           `json:"availability_status"`
	BookingID          pgtype.UUID      `json:"booking_id"`
	UserID             pgtype.UUID      `json:"user_id"`
	UserName           pgtype.Text      `json:"user_name"`
	UserEmail          pgtype.Text      `json:"user_email"`
	BallPicker         pgtype.Bool      `json:"ball_picker"`
	Payment            pgtype.Text      `json:"payment"`
	SocietyName        pgtype.Text      `json:"society_name"`
	BookedAt           pgtype.Timestamp `json:"booked_at"`
}

func (q *Queries) GetSlotsWithBookingsForRange(ctx context.Context, arg GetSlotsWithBookingsForRangeParams) ([]GetSlotsWithBookingsForRangeRow, error) {
	rows, err := q.db.Query(ctx, getSlotsWithBookingsForRange, arg.StartDate, arg.EndDate)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var items []GetSlotsWithBookingsForRangeRow
	for rows.Next() {
		var i GetSlotsWithBookingsForRangeRow
		if err := rows.Scan(
			&i.SlotID,
			&i.SlotDate,
			&i.StartTime,
			&i.EndTime,
			&i.AvailabilityStatus,
			&i.BookingID,
			&i.UserID,
			&i.UserName,
			&i.UserEmail,
			&i.BallPicker,
			&i.Payment,
			&i.SocietyName,
			&i.BookedAt,
		); err != nil {
			return nil, err
		}
		items = append(items, i)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return items, nil
}
