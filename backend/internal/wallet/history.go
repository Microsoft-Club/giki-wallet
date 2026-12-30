package wallet

import (
	"context"
	"math"
	"net/http"
	"strings"

	"github.com/google/uuid"
	"github.com/hash-walker/giki-wallet/internal/common"
	commonerrors "github.com/hash-walker/giki-wallet/internal/common/errors"
	"github.com/hash-walker/giki-wallet/internal/types"
	wallet "github.com/hash-walker/giki-wallet/internal/wallet/wallet_db"
)

const (
	padelTag         = "PADDLE"
	typeRefund       = "REFUND"
	typePadelRefund  = "PADEL_REFUND"
	typePadelAdmin   = "PADEL_ADMIN_REFUND"
	padelTypePrefix  = "PADEL_"
	maxHistoryPage   = 100
	cancelledByUser  = "USER"
	cancelledByAdmin = "ADMIN"
)

// historyPage reads page and page_size. Without page_size it returns the
// largest page, which is what clients that don't paginate rely on.
func historyPage(r *http.Request) (page, pageSize int) {
	var p common.PaginationParams
	_ = p.Bind(r) // never fails: bad values fall back to defaults

	if r.URL.Query().Get("page_size") == "" || p.PageSize > maxHistoryPage {
		p.PageSize = maxHistoryPage
	}
	// The query offset is an int32.
	if last := math.MaxInt32 / p.PageSize; p.Page > last {
		p.Page = last
	}
	return p.Page, p.PageSize
}

// historyType tells padel refunds apart from transport refunds, because the
// ledger stores both as REFUND and only the tag differs.
func historyType(txnType, tag string) string {
	if txnType == typeRefund && tag == padelTag {
		return typePadelRefund
	}
	return txnType
}

// attachPadelBookings adds slot and status details to the padel entries.
// Only the user's own bookings are looked up.
func (s *Service) attachPadelBookings(ctx context.Context, userID uuid.UUID, items []TransactionHistoryItem) error {
	var ids []uuid.UUID
	for _, item := range items {
		if id, ok := padelBookingID(item); ok {
			ids = append(ids, id)
		}
	}
	if len(ids) == 0 {
		return nil
	}

	rows, err := s.q.GetPadelBookingsForHistory(ctx, wallet.GetPadelBookingsForHistoryParams{
		UserID:     userID,
		BookingIds: ids,
	})
	if err != nil {
		return commonerrors.Wrap(ErrDatabase, err)
	}

	bookings := make(map[uuid.UUID]*PadelBookingDetails, len(rows))
	for _, row := range rows {
		bookings[row.BookingID] = padelBookingDetails(row)
	}

	for i := range items {
		id, ok := padelBookingID(items[i])
		if !ok {
			continue
		}
		booking := bookings[id]
		items[i].PadelBooking = booking
		if items[i].Type == typePadelRefund && booking != nil &&
			booking.CancelledBy != nil && *booking.CancelledBy == cancelledByAdmin {
			items[i].Type = typePadelAdmin
		}
	}
	return nil
}

func padelBookingID(item TransactionHistoryItem) (uuid.UUID, bool) {
	if !strings.HasPrefix(item.Type, padelTypePrefix) {
		return uuid.Nil, false
	}
	id, err := uuid.Parse(item.ReferenceID)
	return id, err == nil
}

func padelBookingDetails(row wallet.GetPadelBookingsForHistoryRow) *PadelBookingDetails {
	d := &PadelBookingDetails{
		BookingID:  row.BookingID,
		SlotDate:   row.SlotDate.Time.Format("2006-01-02"),
		StartTime:  types.LocalTime{Time: row.StartTime},
		EndTime:    types.LocalTime{Time: row.EndTime},
		BallPicker: row.BallPicker,
		Status:     PadelBookingConfirmed,
	}
	if row.IsCancelled {
		d.Status = PadelBookingCancelled
		if row.IsRefunded {
			d.Status = PadelBookingRefunded
		}
		by := cancelledByUser
		if row.CancelledByAdmin {
			by = cancelledByAdmin
		}
		d.CancelledBy = &by
	}
	return d
}
