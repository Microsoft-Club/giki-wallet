package padel

import (
	"net/http"

	"github.com/hash-walker/giki-wallet/internal/common/errors"
)

// The frontend matches on ALREADY_BOOKED_TODAY, SLOT_TAKEN and SLOT_IN_PAST.
var (
	ErrInvalidSlot        = errors.New("INVALID_SLOT", http.StatusBadRequest, "Send court_name, slot_date (YYYY-MM-DD) and a 1-hour start_time and end_time (HH:MM)")
	ErrSlotNotFound       = errors.New("SLOT_NOT_FOUND", http.StatusNotFound, "This padel slot does not exist")
	ErrSlotInPast         = errors.New("SLOT_IN_PAST", http.StatusConflict, "This slot has already started")
	ErrSlotTaken          = errors.New("SLOT_TAKEN", http.StatusConflict, "Someone else just booked this slot")
	ErrAlreadyBookedToday = errors.New("ALREADY_BOOKED_TODAY", http.StatusConflict, "You already have a padel booking on this day")
	ErrBookingNotFound    = errors.New("BOOKING_NOT_FOUND", http.StatusNotFound, "Padel booking not found")
	ErrAlreadyCancelled   = errors.New("ALREADY_CANCELLED", http.StatusConflict, "This booking is already cancelled")
	ErrCancellationClosed = errors.New("CANCELLATION_CLOSED", http.StatusConflict, "Bookings can only be cancelled at least 3 hours before the slot starts")
	ErrPriceNotConfigured = errors.New("PADEL_PRICE_NOT_CONFIGURED", http.StatusInternalServerError, "Padel prices are not configured")
)
