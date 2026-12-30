package api

import (
	"context"
	"encoding/json"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hash-walker/giki-wallet/internal/padel"
	"github.com/hash-walker/giki-wallet/internal/wallet"
)

type cancelReply struct {
	Status int
	Data   padel.CancelBookingResponse
	Error  struct{ Code string }
}

func (e *bookingEnv) cancel(authorization, bookingID string) cancelReply {
	req := httptest.NewRequest("POST", "/padel/bookings/"+bookingID+"/cancel", nil)
	if authorization != "" {
		req.Header.Set("Authorization", authorization)
	}
	rec := httptest.NewRecorder()
	e.server.Router.ServeHTTP(rec, req)
	reply := cancelReply{Status: rec.Code}
	if err := json.Unmarshal(rec.Body.Bytes(), &reply); err != nil {
		e.t.Errorf("bad JSON %q: %v", rec.Body, err)
	}
	return reply
}

func (e *bookingEnv) wantCancelError(got cancelReply, status int, code string) {
	e.t.Helper()
	if got.Status != status || got.Error.Code != code {
		e.t.Errorf("want %d %s, got %d %s", status, code, got.Status, got.Error.Code)
	}
}

// moveSlot changes when a booked slot starts, relative to now in GIKI time.
func (e *bookingEnv) moveSlot(bookingID uuid.UUID, fromNow time.Duration) {
	e.t.Helper()
	start := time.Now().In(e.loc).Add(fromNow)
	// The slot's end only has to be after its start on the same day.
	e.exec(`UPDATE giki_padel.paddle_slots SET slot_date=$2::text::date, start_time=$3::text::time, end_time='23:59:59.999'
		WHERE slot_id=(SELECT paddle_slot_id FROM giki_padel.paddle_booking WHERE booking_id=$1)`,
		bookingID, start.Format("2006-01-02"), start.Format("15:04:05"))
}

// isActive reports whether the booking is active and its slot booked. It fails
// the test if the two disagree.
func (e *bookingEnv) isActive(bookingID uuid.UUID) bool {
	e.t.Helper()
	var cancelled bool
	var status string
	e.must(e.pool.QueryRow(context.Background(), `SELECT b.is_cancelled, s.availability_status
		FROM giki_padel.paddle_booking b JOIN giki_padel.paddle_slots s ON s.slot_id=b.paddle_slot_id
		WHERE b.booking_id=$1`, bookingID).Scan(&cancelled, &status))
	if cancelled != (status == "FREE") {
		e.t.Errorf("cancelled=%v but slot is %s", cancelled, status)
	}
	return !cancelled
}

func (e *bookingEnv) mustBook(user uuid.UUID, body string) uuid.UUID {
	e.t.Helper()
	got := e.book(user, body)
	if got.Status != 201 {
		e.t.Fatalf("booking failed: %+v", got)
	}
	return got.Data.Booking.BookingID
}

func TestPadelCancellation(t *testing.T) {
	e := newBookingEnv(t)
	e.exec(`UPDATE giki_wallet.system_configs SET value='10050' WHERE key='PADEL_BALL_PICKER_FEE_PAISA'`)
	d := e.day(2)
	e.slot("Court 1", d, "17:00", "18:00")
	e.slot("Court 1", d, "18:00", "19:00")
	student, other := e.user(200000), e.user(200000)
	auth := e.token(student)
	body := slotBody("Court 1", d, "17:00", "18:00", true)

	id := e.mustBook(student, body)
	e.wantCancelError(e.cancel("", id.String()), 401, "MISSING_AUTH_HEADER")
	e.wantCancelError(e.cancel(auth, "abc"), 400, "INVALID_UUID")
	e.wantCancelError(e.cancel(auth, uuid.NewString()), 404, "BOOKING_NOT_FOUND")
	e.wantCancelError(e.cancel(e.token(other), id.String()), 404, "BOOKING_NOT_FOUND")
	if !e.isActive(id) || e.balance(student) != 1399.5 {
		t.Fatal("a refused cancellation changed the booking or balance")
	}

	// The refund is what was paid, even if prices changed since.
	e.exec(`UPDATE giki_wallet.system_configs SET value='90000' WHERE key='PADEL_SLOT_PRICE_PAISA'`)
	got := e.cancel(auth, id.String())
	if got.Status != 200 || got.Data.BookingID != id || got.Data.RefundedAmount != 600.5 ||
		got.Data.NewBalance == nil || *got.Data.NewBalance != 2000 {
		t.Fatalf("cancel: %+v", got)
	}
	if e.isActive(id) || e.balance(student) != 2000 {
		t.Error("cancellation not saved or not refunded")
	}
	if h := e.lastTransaction(student); !strings.HasSuffix(h.Type, "REFUND") || h.Amount != 600.5 || h.ReferenceID != id.String() {
		t.Errorf("refund missing from history: %+v", h)
	}
	e.wantCancelError(e.cancel(auth, id.String()), 409, "ALREADY_CANCELLED")
	e.exec(`UPDATE giki_wallet.system_configs SET value='50000' WHERE key='PADEL_SLOT_PRICE_PAISA'`)

	// The slot and the user's day are free again.
	taken := e.mustBook(other, body)
	again := e.mustBook(student, slotBody("Court 1", d, "18:00", "19:00", false))
	if e.isActive(taken) == false || e.isActive(again) == false {
		t.Error("rebooked slots are not active")
	}

	// A booking whose payment is missing is not cancelled without a refund.
	e.exec(`UPDATE giki_wallet.transactions SET reference_id='lost' WHERE reference_id=$1`, taken.String())
	e.wantCancelError(e.cancel(e.token(other), taken.String()), 409, "PADEL_PAYMENT_CONFLICT")
	if !e.isActive(taken) {
		t.Error("booking was cancelled although the refund failed")
	}
}

func TestPadelCancellationCutoff(t *testing.T) {
	e := newBookingEnv(t)
	d := e.day(2)
	e.slot("Court 1", d, "17:00", "18:00")
	student := e.user(100000)
	id := e.mustBook(student, slotBody("Court 1", d, "17:00", "18:00", false))

	for _, fromNow := range []time.Duration{3*time.Hour - time.Minute, time.Minute, -time.Hour} {
		e.moveSlot(id, fromNow)
		e.wantCancelError(e.cancel(e.token(student), id.String()), 409, "CANCELLATION_CLOSED")
	}
	if !e.isActive(id) || e.balance(student) != 500 {
		t.Error("a late cancellation changed the booking or balance")
	}
	e.moveSlot(id, 3*time.Hour+time.Minute)
	if got := e.cancel(e.token(student), id.String()); got.Status != 200 || got.Data.RefundedAmount != 500 {
		t.Errorf("cancel just before the cutoff: %+v", got)
	}
}

func TestPadelCancellationFree(t *testing.T) {
	e := newBookingEnv(t)
	e.exec(`UPDATE giki_wallet.system_configs SET value='0' WHERE key='PADEL_SLOT_PRICE_PAISA'`)
	d := e.day(2)
	e.slot("Court 1", d, "17:00", "18:00")
	student := e.user(0)
	id := e.mustBook(student, slotBody("Court 1", d, "17:00", "18:00", false))
	if got := e.cancel(e.token(student), id.String()); got.Status != 200 || got.Data.RefundedAmount != 0 {
		t.Errorf("free booking: %+v", got)
	}
	if e.isActive(id) {
		t.Error("free booking still active")
	}
}

func TestPadelCancellationConcurrent(t *testing.T) {
	e := newBookingEnv(t)
	d := e.day(2)
	e.slot("Court 1", d, "17:00", "18:00")
	student := e.user(100000)
	id := e.mustBook(student, slotBody("Court 1", d, "17:00", "18:00", false))

	const n = 15
	replies := make([]cancelReply, n)
	var wg sync.WaitGroup
	for i := range n {
		wg.Add(1)
		go func() {
			defer wg.Done()
			replies[i] = e.cancel(e.token(student), id.String())
		}()
	}
	wg.Wait()

	succeeded := 0
	for _, r := range replies {
		if r.Status == 200 {
			succeeded++
		} else {
			e.wantCancelError(r, 409, "ALREADY_CANCELLED")
		}
	}
	revenue, err := e.wallets.GetSystemWalletBalance(context.Background(), wallet.PadelSystemWallet, wallet.SystemWalletRevenue)
	e.must(err)
	if succeeded != 1 || e.balance(student) != 1000 || revenue != 0 {
		t.Errorf("refunded more than once: %d succeeded, balance %v, revenue %v", succeeded, e.balance(student), revenue)
	}
}
