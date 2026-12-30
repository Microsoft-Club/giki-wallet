package padel

import (
	"time"

	"github.com/google/uuid"
	"github.com/hash-walker/giki-wallet/internal/types"
)

// PricesResponse holds the current prices in G-Bux.
type PricesResponse struct {
	SlotPrice     float64 `json:"slot_price"`
	BallPickerFee float64 `json:"ball_picker_fee"`
}

type CreateBookingRequest struct {
	CourtName  string          `json:"court_name"`
	SlotDate   string          `json:"slot_date"` // YYYY-MM-DD, GIKI time
	StartTime  types.LocalTime `json:"start_time"`
	EndTime    types.LocalTime `json:"end_time"`
	BallPicker bool            `json:"ball_picker"`
}

type CreateBookingResponse struct {
	Booking    BookingResponse `json:"booking"`
	NewBalance *float64        `json:"new_balance,omitempty"`
}

// BookingResponse is a booking as shown to its owner. Amounts are in G-Bux.
type BookingResponse struct {
	BookingID     uuid.UUID       `json:"booking_id"`
	BookingCode   string          `json:"booking_code"`
	CourtName     string          `json:"court_name"`
	SlotDate      string          `json:"slot_date"`
	StartTime     types.LocalTime `json:"start_time"`
	EndTime       types.LocalTime `json:"end_time"`
	BallPicker    bool            `json:"ball_picker"`
	SlotPrice     float64         `json:"slot_price"`
	BallPickerFee *float64        `json:"ball_picker_fee"` // null without a ball picker
	Payment       float64         `json:"payment"`         // total charged
	IsCancelled   bool            `json:"is_cancelled"`
	CreatedAt     time.Time       `json:"created_at"`
}

type CancelBookingResponse struct {
	BookingID      uuid.UUID `json:"booking_id"`
	RefundedAmount float64   `json:"refunded_amount"` // G-Bux
	NewBalance     *float64  `json:"new_balance,omitempty"`
}
