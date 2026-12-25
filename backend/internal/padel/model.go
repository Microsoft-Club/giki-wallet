package padel

import (
	"time"

	"github.com/google/uuid"
	"github.com/hash-walker/giki-wallet/internal/types"
)

type WeeklySlotsResponse struct {
	StartDate string         `json:"start_date"`
	EndDate   string         `json:"end_date"`
	Summary   SlotsSummary   `json:"summary"`
	Slots     []SlotResponse `json:"slots"`
}

type SlotsSummary struct {
	Total  int `json:"total"`
	Booked int `json:"booked"`
	Free   int `json:"free"`
}

type SlotResponse struct {
	SlotID             uuid.UUID        `json:"slot_id"`
	SlotDate           string           `json:"slot_date"`
	StartTime          types.LocalTime  `json:"start_time"`
	EndTime            types.LocalTime  `json:"end_time"`
	AvailabilityStatus string           `json:"availability_status"` // FREE or BOOKED
	Booking            *BookingResponse `json:"booking"`             // null when there is no active booking
}

type BookingResponse struct {
	BookingID   uuid.UUID `json:"booking_id"`
	UserID      uuid.UUID `json:"user_id"`
	UserName    string    `json:"user_name"`
	UserEmail   string    `json:"user_email"`
	BallPicker  bool      `json:"ball_picker"`
	Payment     string    `json:"payment"` // exact decimal as text, e.g. "500.00"
	SocietyName string    `json:"society_name,omitempty"`
	BookedAt    time.Time `json:"booked_at"`
}
