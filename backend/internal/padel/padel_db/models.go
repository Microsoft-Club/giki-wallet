// PLACEHOLDER with the same shape sqlc generates.
// Run `make sqlc-generate` in /backend to replace this folder with the real output.

package padel_db

import (
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
)

type GikiPadelPaddleBooking struct {
	BookingID    uuid.UUID        `json:"booking_id"`
	PaddleSlotID uuid.UUID        `json:"paddle_slot_id"`
	UserID       uuid.UUID        `json:"user_id"`
	BallPicker   bool             `json:"ball_picker"`
	Payment      pgtype.Numeric   `json:"payment"`
	SocietyName  pgtype.Text      `json:"society_name"`
	IsCancelled  bool             `json:"is_cancelled"`
	CreatedAt    pgtype.Timestamp `json:"created_at"`
}

type GikiPadelPaddleSlot struct {
	SlotID             uuid.UUID   `json:"slot_id"`
	StartTime          pgtype.Time `json:"start_time"`
	EndTime            pgtype.Time `json:"end_time"`
	SlotDate           pgtype.Date `json:"slot_date"`
	AvailabilityStatus string      `json:"availability_status"`
}
