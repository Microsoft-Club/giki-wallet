package padel

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/hash-walker/giki-wallet/internal/audit"
	"github.com/hash-walker/giki-wallet/internal/auth"
	"github.com/hash-walker/giki-wallet/internal/common"
	app "github.com/hash-walker/giki-wallet/internal/common/errors"
	"github.com/hash-walker/giki-wallet/internal/middleware"
	"github.com/hash-walker/giki-wallet/internal/padel/padel_db"
	"github.com/jackc/pgx/v5"
)

type cancellationRequest struct {
	Reason  string `json:"reason"`
	Message string `json:"message"`
	Refund  *bool  `json:"refund_to_wallet"`
}

type cancellationResult struct {
	BookingID     uuid.UUID `json:"booking_id"`
	SlotID        uuid.UUID `json:"slot_id"`
	Status        string    `json:"status"`
	RefundedMinor int64     `json:"refunded_minor"`
}

func (h *Handler) CancelBooking(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	requestID := middleware.GetRequestID(ctx)
	// A state-changing admin action requires explicit bearer credentials.
	token, err := auth.GetBearerToken(r.Header.Get("Authorization"))
	if err != nil || token == "" {
		middleware.HandleError(w, app.ErrUnauthorized, requestID)
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "booking_id"))
	if err != nil || id == uuid.Nil {
		middleware.HandleError(w, app.ErrInvalidUUID, requestID)
		return
	}
	var req cancellationRequest
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192))
	decoder.DisallowUnknownFields()
	if decoder.Decode(&req) != nil || decoder.Decode(new(any)) != io.EOF {
		middleware.HandleError(w, app.ErrInvalidJSON, requestID)
		return
	}
	req.Reason = strings.TrimSpace(req.Reason)
	req.Message = strings.TrimSpace(req.Message)
	if req.Refund == nil || req.Reason == "" || utf8.RuneCountInString(req.Reason) > 120 ||
		utf8.RuneCountInString(req.Message) > 1000 || strings.ContainsRune(req.Reason+req.Message, 0) {
		middleware.HandleError(w, app.ErrInvalidInput, requestID)
		return
	}
	result, err := h.service.cancelBooking(ctx, id, req, common.GetClientIP(r), r.UserAgent())
	if err != nil {
		middleware.HandleError(w, err, requestID)
		return
	}
	common.ResponseWithJSON(w, http.StatusOK, result, requestID)
}

func (s *Service) cancelBooking(ctx context.Context, id uuid.UUID, req cancellationRequest, ip, agent string) (*cancellationResult, error) {
	actor, ok := auth.GetUserIDFromContext(ctx)
	role, _ := auth.GetUserRoleFromContext(ctx)
	if !ok || (role != auth.RolePadelAdmin && role != auth.RoleSuperAdmin) {
		return nil, app.ErrForbidden
	}
	result := cancellationResult{BookingID: id, Status: "CANCELLED"}
	err := common.WithTransaction(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		// Reject an otherwise valid JWT if its owner's privileges were revoked.
		_, err := q.LockActiveAdmin(ctx, padel_db.LockActiveAdminParams{ID: actor, UserType: role})
		if errors.Is(err, pgx.ErrNoRows) {
			return app.ErrForbidden
		}
		if err != nil {
			return app.Wrap(app.ErrDatabase, err)
		}

		booking, err := q.LockBookingForCancellation(ctx, padel_db.LockBookingForCancellationParams{
			BookingID: id, ZoneName: s.loc.String(),
		})
		if errors.Is(err, pgx.ErrNoRows) {
			return app.ErrNotFound
		}
		if err != nil {
			return app.Wrap(app.ErrDatabase, err)
		}
		if booking.IsCancelled {
			return app.New("ALREADY_CANCELLED", http.StatusConflict, "Booking already cancelled")
		}
		if !booking.Upcoming {
			return app.New("SLOT_STARTED", http.StatusConflict, "The slot has already started")
		}
		if booking.AvailabilityStatus != "BOOKED" || booking.PaidMinor < 0 {
			return app.ErrConflict
		}
		result.SlotID = booking.PaddleSlotID
		changed, err := q.CancelBooking(ctx, id)
		if err != nil {
			return app.Wrap(app.ErrDatabase, err)
		}
		if changed != 1 {
			return app.ErrConflict
		}
		changed, err = q.ReleaseSlot(ctx, result.SlotID)
		if err != nil {
			return app.Wrap(app.ErrDatabase, err)
		}
		if changed != 1 {
			return app.ErrConflict
		}

		if *req.Refund && booking.PaidMinor > 0 {
			if err := s.wallet.RefundPadelBooking(ctx, tx, id, booking.UserID, booking.PaidMinor); err != nil {
				return err
			}
			result.RefundedMinor = booking.PaidMinor
		}
		return s.audit.LogSecurityEventTx(ctx, tx, audit.Event{
			ActorID: &actor, TargetID: &id, Action: audit.ActionAdminCancelPadelBooking,
			IPAddress: ip, UserAgent: agent, Status: audit.StatusSuccess,
			Details: map[string]any{"reason": req.Reason, "message": req.Message, "slot_id": result.SlotID,
				"refund_to_wallet": *req.Refund, "refunded_minor": result.RefundedMinor},
		})
	})
	if err != nil {
		return nil, err
	}
	return &result, nil
}
