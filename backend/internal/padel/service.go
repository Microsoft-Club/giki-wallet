package padel

import (
	"context"
	"errors"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hash-walker/giki-wallet/internal/common"
	commonerrors "github.com/hash-walker/giki-wallet/internal/common/errors"
	"github.com/hash-walker/giki-wallet/internal/config_management"
	"github.com/hash-walker/giki-wallet/internal/padel/padel_db"
	"github.com/hash-walker/giki-wallet/internal/types"
	"github.com/hash-walker/giki-wallet/internal/wallet"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	dateLayout   = "2006-01-02"
	slotDuration = time.Hour

	// Users can cancel, with a full refund, up to this long before the start.
	cancellationNotice = 3 * time.Hour
)

type Service struct {
	pool   *pgxpool.Pool
	q      *padel_db.Queries
	wallet *wallet.Service
	config *config_management.Service
	loc    *time.Location
}

func NewService(pool *pgxpool.Pool, wallets *wallet.Service, configs *config_management.Service, loc *time.Location) *Service {
	return &Service{pool: pool, q: padel_db.New(pool), wallet: wallets, config: configs, loc: loc}
}

// GetPrices returns the prices the next booking will be charged.
func (s *Service) GetPrices(ctx context.Context) (*PricesResponse, error) {
	slotPrice, ballPickerFee, err := s.config.GetPadelPrices(ctx)
	if err != nil {
		return nil, commonerrors.Wrap(ErrPriceNotConfigured, err)
	}
	return &PricesResponse{SlotPrice: toGBux(slotPrice), BallPickerFee: toGBux(ballPickerFee)}, nil
}

// CreateBooking books a 1-hour slot and pays for it from the user's wallet.
// The booking, slot status and payment are saved together or not at all.
func (s *Service) CreateBooking(ctx context.Context, userID uuid.UUID, req CreateBookingRequest) (*CreateBookingResponse, error) {
	court, start, end, err := s.parseSlot(req)
	if err != nil {
		return nil, err
	}

	slotPrice, ballPickerFee, err := s.config.GetPadelPrices(ctx)
	if err != nil {
		return nil, commonerrors.Wrap(ErrPriceNotConfigured, err)
	}
	total := slotPrice
	if req.BallPicker {
		total += ballPickerFee
	}

	// Both upserts lock the wallet row, so they run before the transaction:
	// the transfer then takes its locks in its own deadlock-free order.
	userWallet, err := s.wallet.GetOrCreateWallet(ctx, nil, userID)
	if err != nil {
		return nil, commonerrors.Wrap(wallet.ErrDatabase, err)
	}
	revenueID, err := s.wallet.GetSystemWalletByName(ctx, wallet.PadelSystemWallet, wallet.SystemWalletRevenue)
	if err != nil {
		return nil, err
	}

	var booking padel_db.CreateBookingRow
	err = common.WithTransaction(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)

		// One booking attempt per user at a time, so two requests for
		// different slots can't both pass the one-per-day check.
		if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(hashtext($1))", userID.String()); err != nil {
			return commonerrors.Wrap(commonerrors.ErrDatabase, err)
		}

		date := pgtype.Date{Time: start, Valid: true}
		slot, err := q.GetSlotForUpdate(ctx, padel_db.GetSlotForUpdateParams{
			CourtName: court, SlotDate: date, StartTime: req.StartTime.Time,
		})
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrSlotNotFound
		}
		if err != nil {
			return commonerrors.Wrap(commonerrors.ErrDatabase, err)
		}
		if slot.EndTime.Microseconds != req.EndTime.Microseconds {
			return ErrSlotNotFound
		}
		// Checked after waiting for the locks, as the slot may have started by then.
		if !time.Now().Before(start) {
			return ErrSlotInPast
		}

		booked, err := q.HasActiveBookingOnDate(ctx, padel_db.HasActiveBookingOnDateParams{UserID: userID, SlotDate: date})
		if err != nil {
			return commonerrors.Wrap(commonerrors.ErrDatabase, err)
		}
		if booked {
			return ErrAlreadyBookedToday
		}
		if slot.AvailabilityStatus != "FREE" {
			return ErrSlotTaken
		}

		booking, err = q.CreateBooking(ctx, padel_db.CreateBookingParams{
			PaddleSlotID: slot.SlotID, UserID: userID, BallPicker: req.BallPicker, PaymentMinor: total,
		})
		if wallet.CheckUniqueConstraintViolation(err) {
			return ErrSlotTaken
		}
		if err != nil {
			return commonerrors.Wrap(commonerrors.ErrDatabase, err)
		}
		if err := q.MarkSlotBooked(ctx, slot.SlotID); err != nil {
			return commonerrors.Wrap(commonerrors.ErrDatabase, err)
		}

		if total == 0 {
			return nil // the ledger does not accept empty transfers
		}
		// One transfer for the whole amount: wallet.RefundPadelBooking looks
		// up this exact charge.
		err = s.wallet.ExecuteTransaction(ctx, tx, userWallet.ID, revenueID, total,
			"PADEL_BOOKING", booking.BookingID.String(), describeBooking(court, start, end, req.BallPicker))
		if errors.Is(err, wallet.ErrInsufficientFunds) {
			return wallet.ErrInsufficientBalance
		}
		return err
	})
	if err != nil {
		return nil, err
	}

	res := &CreateBookingResponse{Booking: BookingResponse{
		BookingID:   booking.BookingID,
		BookingCode: bookingCode(booking.BookingID),
		CourtName:   court,
		SlotDate:    start.Format(dateLayout),
		StartTime:   req.StartTime,
		EndTime:     req.EndTime,
		BallPicker:  req.BallPicker,
		SlotPrice:   toGBux(slotPrice),
		Payment:     toGBux(total),
		CreatedAt:   booking.BookedAt,
	}}
	if req.BallPicker {
		fee := toGBux(ballPickerFee)
		res.Booking.BallPickerFee = &fee
	}

	res.NewBalance = s.balanceAfter(ctx, userID, booking.BookingID)
	return res, nil
}

// CancelBooking cancels the user's own booking and refunds everything they
// paid for it. The cancellation, freed slot and refund are saved together or
// not at all.
func (s *Service) CancelBooking(ctx context.Context, userID, bookingID uuid.UUID) (*CancelBookingResponse, error) {
	var refunded int64
	err := common.WithTransaction(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)

		// Someone else's booking is reported as not found.
		booking, err := q.GetUserBookingForUpdate(ctx, padel_db.GetUserBookingForUpdateParams{BookingID: bookingID, UserID: userID})
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrBookingNotFound
		}
		if err != nil {
			return commonerrors.Wrap(commonerrors.ErrDatabase, err)
		}
		if booking.IsCancelled {
			return ErrAlreadyCancelled
		}
		// Checked after waiting for the lock, as the cutoff may have passed by then.
		if !canCancel(s.slotStart(booking.SlotDate, booking.StartTime), time.Now()) {
			return ErrCancellationClosed
		}

		if err := q.CancelBooking(ctx, bookingID); err != nil {
			return commonerrors.Wrap(commonerrors.ErrDatabase, err)
		}
		if err := q.MarkSlotFree(ctx, booking.PaddleSlotID); err != nil {
			return commonerrors.Wrap(commonerrors.ErrDatabase, err)
		}

		if booking.PaidMinor == 0 {
			return nil
		}
		// Adds the refund to the user's transaction history. It fails if the
		// original payment is missing or was already refunded.
		if err := s.wallet.RefundPadelBooking(ctx, tx, bookingID, userID, booking.PaidMinor); err != nil {
			return err
		}
		refunded = booking.PaidMinor
		return nil
	})
	if err != nil {
		return nil, err
	}

	return &CancelBookingResponse{
		BookingID:      bookingID,
		RefundedAmount: toGBux(refunded),
		NewBalance:     s.balanceAfter(ctx, userID, bookingID),
	}, nil
}

// slotStart combines a stored slot date and time, which are GIKI local time.
func (s *Service) slotStart(date pgtype.Date, start pgtype.Time) time.Time {
	y, m, d := date.Time.Date()
	return time.Date(y, m, d, 0, 0, 0, 0, s.loc).Add(sinceMidnight(types.LocalTime{Time: start}))
}

func canCancel(start, now time.Time) bool {
	return !now.After(start.Add(-cancellationNotice))
}

// balanceAfter returns the wallet balance once a booking or cancellation is
// saved. By then the money has moved, so a failed read is only logged: it must
// not look like the request itself failed.
func (s *Service) balanceAfter(ctx context.Context, userID, bookingID uuid.UUID) *float64 {
	balance, err := s.wallet.GetUserBalance(ctx, userID)
	if err != nil {
		log.Printf("padel: read balance after booking %s changed: %v", bookingID, err)
		return nil
	}
	return &balance.Balance
}

// parseSlot validates the request and returns the slot's start and end in GIKI time.
func (s *Service) parseSlot(req CreateBookingRequest) (court string, start, end time.Time, err error) {
	court = strings.TrimSpace(req.CourtName)
	date, dateErr := time.ParseInLocation(dateLayout, req.SlotDate, s.loc)
	if court == "" || dateErr != nil || !req.StartTime.Valid || !req.EndTime.Valid {
		return "", start, end, ErrInvalidSlot
	}
	start = date.Add(sinceMidnight(req.StartTime))
	end = date.Add(sinceMidnight(req.EndTime))
	if end.Sub(start) != slotDuration {
		return "", start, end, ErrInvalidSlot
	}
	return court, start, end, nil
}

func sinceMidnight(t types.LocalTime) time.Duration {
	return time.Duration(t.Microseconds) * time.Microsecond
}

// describeBooking is the text shown in the user's transaction history.
func describeBooking(court string, start, end time.Time, ballPicker bool) string {
	text := fmt.Sprintf("%s · %s – %s slot", court, start.Format("2 Jan 2006, 15:04"), end.Format("15:04"))
	if ballPicker {
		text += " · ball picker"
	}
	return text
}

// bookingCode is a short code for people to read out, derived from the ID.
func bookingCode(id uuid.UUID) string {
	return "PDL-" + strings.ToUpper(id.String()[:8])
}

func toGBux(minor int64) float64 {
	return float64(minor) / 100
}
