package padel

import (
	"context"
	"time"

	"github.com/google/uuid"
	"github.com/hash-walker/giki-wallet/internal/audit"
	commonerrors "github.com/hash-walker/giki-wallet/internal/common/errors"
	"github.com/hash-walker/giki-wallet/internal/padel/padel_db"
	"github.com/hash-walker/giki-wallet/internal/types"
	"github.com/hash-walker/giki-wallet/internal/wallet"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Service struct {
	pool   *pgxpool.Pool
	wallet *wallet.Service
	audit  *audit.Service
	q      *padel_db.Queries
	loc    *time.Location
}

func NewService(dbPool *pgxpool.Pool, loc *time.Location, wallets *wallet.Service, logs *audit.Service) *Service {
	return &Service{pool: dbPool, q: padel_db.New(dbPool), loc: loc, wallet: wallets, audit: logs}
}

// GetWeeklySlots returns every slot between start and end (both included),
// with the active booking of each slot (nil when the slot has none).
func (s *Service) GetWeeklySlots(ctx context.Context, start, end time.Time) (*WeeklySlotsResponse, error) {
	rows, err := s.q.GetSlotsWithBookingsForRange(ctx, padel_db.GetSlotsWithBookingsForRangeParams{
		StartDate: pgtype.Date{Time: start, Valid: true},
		EndDate:   pgtype.Date{Time: end, Valid: true},
	})
	if err != nil {
		return nil, commonerrors.Wrap(commonerrors.ErrDatabase, err)
	}

	resp := &WeeklySlotsResponse{
		StartDate: start.Format(dateLayout),
		EndDate:   end.Format(dateLayout),
		Slots:     make([]SlotResponse, 0, len(rows)), // [] not null in JSON
	}

	for _, row := range rows {
		slot := SlotResponse{
			SlotID:             row.SlotID,
			SlotDate:           row.SlotDate.Time.Format(dateLayout),
			StartTime:          types.LocalTime{Time: row.StartTime},
			EndTime:            types.LocalTime{Time: row.EndTime},
			AvailabilityStatus: row.AvailabilityStatus,
		}

		if row.BookingID.Valid {
			slot.Booking = &BookingResponse{
				BookingID:   uuid.UUID(row.BookingID.Bytes),
				UserID:      uuid.UUID(row.UserID.Bytes),
				UserName:    row.UserName.String,
				UserEmail:   row.UserEmail.String,
				BallPicker:  row.BallPicker.Bool,
				Payment:     row.Payment,
				SocietyName: row.SocietyName.String,
				BookedAt:    row.BookedAt.Time,
			}
		}

		resp.Summary.Total++
		if row.AvailabilityStatus == "BOOKED" {
			resp.Summary.Booked++
		} else {
			resp.Summary.Free++
		}
		resp.Slots = append(resp.Slots, slot)
	}

	return resp, nil
}
