package api

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/hash-walker/giki-wallet/internal/audit"
	"github.com/hash-walker/giki-wallet/internal/auth"
	"github.com/hash-walker/giki-wallet/internal/config_management"
	"github.com/hash-walker/giki-wallet/internal/padel"
	"github.com/hash-walker/giki-wallet/internal/wallet"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// bookingTestDB creates a throwaway database with the migrations padel needs.
func bookingTestDB(t *testing.T) *pgxpool.Pool {
	t.Helper()
	url := os.Getenv("PADEL_TEST_URL")
	if url == "" {
		t.Skip("set PADEL_TEST_URL to a test Postgres server with CREATEDB")
	}
	ctx := context.Background()
	admin, err := pgx.Connect(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { admin.Close(ctx) })
	name := "booking_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	if _, err := admin.Exec(ctx, "CREATE DATABASE "+name); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if _, err := admin.Exec(ctx, "DROP DATABASE "+name); err != nil {
			t.Error(err)
		}
	})
	config, err := pgxpool.ParseConfig(url)
	if err != nil {
		t.Fatal(err)
	}
	config.ConnConfig.Database = name
	config.MaxConns = 20
	pool, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	for _, migration := range []string{
		"001_wallet_init", "002_users", "005_wallets", "012_system_audit_logs", "013_system_configs",
		"019_fix_wallet_race_condition", "020_prevent_ledger_corruption", "021_fix_ledger_balance_ordering",
		"026_padel", "028_padel_booking",
	} {
		raw, err := os.ReadFile("../../sql/schema/" + migration + ".sql")
		if err != nil {
			t.Fatal(err)
		}
		sql := string(raw)
		if end := strings.Index(strings.ToLower(sql), "-- +goose down"); end >= 0 {
			sql = sql[:end]
		}
		if _, err := pool.Exec(ctx, sql); err != nil {
			t.Fatal(migration, err)
		}
	}
	return pool
}

type bookingEnv struct {
	t       *testing.T
	pool    *pgxpool.Pool
	wallets *wallet.Service
	server  *Server
	loc     *time.Location
}

func newBookingEnv(t *testing.T) *bookingEnv {
	pool := bookingTestDB(t)
	loc, err := time.LoadLocation("Asia/Karachi")
	if err != nil {
		t.Fatal(err)
	}
	logs := audit.NewService(pool)
	wallets := wallet.NewService(pool, "test-ledger")
	login := auth.NewHandler(auth.NewService(pool, "test-secret", nil), logs, "")
	handler := padel.NewHandler(padel.NewService(pool, wallets, config_management.NewService(pool), loc))
	server := NewServer(nil, login, nil, nil, wallet.NewHandler(wallets), nil, logs, nil, nil, nil, handler)
	server.MountRoutes()
	return &bookingEnv{t: t, pool: pool, wallets: wallets, server: server, loc: loc}
}

func (e *bookingEnv) must(err error) {
	e.t.Helper()
	if err != nil {
		e.t.Fatal(err)
	}
}

func (e *bookingEnv) exec(query string, args ...any) {
	e.t.Helper()
	_, err := e.pool.Exec(context.Background(), query, args...)
	e.must(err)
}

func (e *bookingEnv) count(query string, args ...any) (n int) {
	e.t.Helper()
	e.must(e.pool.QueryRow(context.Background(), query, args...).Scan(&n))
	return n
}

// user creates a student with a wallet balance in paisa.
func (e *bookingEnv) user(balance int64) uuid.UUID {
	e.t.Helper()
	ctx, id := context.Background(), uuid.New()
	e.exec(`INSERT INTO giki_wallet.users(id,name,email,phone_number,password_hash,user_type,is_active,is_verified)
		VALUES($1,'student',$2,$3,'x','STUDENT',true,true)`, id, id.String()+"@test", id.String()[:15])
	personal, err := e.wallets.GetOrCreateWallet(ctx, nil, id)
	e.must(err)
	if balance > 0 {
		liability, err := e.wallets.GetSystemWalletByName(ctx, wallet.GikiWallet, wallet.SystemWalletLiability)
		e.must(err)
		e.must(e.wallets.ExecuteTransaction(ctx, nil, liability, personal.ID, balance, "JAZZCASH_DEPOSIT", id.String(), "Top up"))
	}
	return id
}

func (e *bookingEnv) balance(id uuid.UUID) float64 {
	e.t.Helper()
	b, err := e.wallets.GetUserBalance(context.Background(), id)
	e.must(err)
	return b.Balance
}

// lastTransaction returns the newest entry of GET /wallet/history.
func (e *bookingEnv) lastTransaction(user uuid.UUID) wallet.TransactionHistoryItem {
	e.t.Helper()
	req := httptest.NewRequest("GET", "/wallet/history", nil)
	req.Header.Set("Authorization", e.token(user))
	rec := httptest.NewRecorder()
	e.server.Router.ServeHTTP(rec, req)
	var reply struct {
		Data []wallet.TransactionHistoryItem
	}
	e.must(json.Unmarshal(rec.Body.Bytes(), &reply))
	if len(reply.Data) == 0 {
		e.t.Fatalf("no history: %d %s", rec.Code, rec.Body)
	}
	return reply.Data[0]
}

func (e *bookingEnv) day(offset int) string {
	return time.Now().In(e.loc).AddDate(0, 0, offset).Format("2006-01-02")
}

func (e *bookingEnv) slot(court, date, start, end string) {
	e.t.Helper()
	e.exec(`INSERT INTO giki_padel.paddle_slots(court_name,slot_date,start_time,end_time)
		VALUES($1,$2::text::date,$3::text::time,$4::text::time)`, court, date, start, end)
}

func slotBody(court, date, start, end string, ballPicker bool) string {
	raw, _ := json.Marshal(map[string]any{
		"court_name": court, "slot_date": date, "start_time": start, "end_time": end, "ball_picker": ballPicker,
	})
	return string(raw)
}

type bookingReply struct {
	Status int
	Data   padel.CreateBookingResponse
	Error  struct{ Code string }
}

func (e *bookingEnv) token(user uuid.UUID) string {
	claims := auth.CustomClaims{UserType: "STUDENT", RegisteredClaims: jwt.RegisteredClaims{
		Subject: user.String(), ExpiresAt: jwt.NewNumericDate(time.Now().Add(time.Hour)),
	}}
	token, err := jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString([]byte("test-secret"))
	if err != nil {
		e.t.Error(err)
	}
	return "Bearer " + token
}

func (e *bookingEnv) book(user uuid.UUID, body string) bookingReply {
	return e.send(e.token(user), body)
}

func (e *bookingEnv) send(authorization, body string) bookingReply {
	req := httptest.NewRequest("POST", "/padel/bookings", strings.NewReader(body))
	if authorization != "" {
		req.Header.Set("Authorization", authorization)
	}
	rec := httptest.NewRecorder()
	e.server.Router.ServeHTTP(rec, req)
	reply := bookingReply{Status: rec.Code}
	if err := json.Unmarshal(rec.Body.Bytes(), &reply); err != nil {
		e.t.Errorf("bad JSON %q: %v", rec.Body, err)
	}
	return reply
}

func (e *bookingEnv) wantError(got bookingReply, status int, code string) {
	e.t.Helper()
	if got.Status != status || got.Error.Code != code {
		e.t.Errorf("want %d %s, got %d %s", status, code, got.Status, got.Error.Code)
	}
}

func TestPadelBooking(t *testing.T) {
	e := newBookingEnv(t)
	ctx := context.Background()
	e.exec(`UPDATE giki_wallet.system_configs SET value='10050' WHERE key='PADEL_BALL_PICKER_FEE_PAISA'`)
	d1, d2 := e.day(1), e.day(2)
	e.slot("Court 1", d1, "17:00", "18:00")
	e.slot("Court 2", d1, "17:00", "18:00")
	e.slot("Court 1", d1, "18:00", "19:00")
	e.slot("Court 1", d2, "17:00", "18:00")
	e.slot("Court 1", e.day(-1), "17:00", "18:00")
	student, second, poor := e.user(200000), e.user(200000), e.user(49999)

	first := e.book(student, slotBody("Court 1", d1, "17:00", "18:00", true))
	if first.Status != http.StatusCreated {
		t.Fatalf("booking failed: %+v", first)
	}
	b := first.Data.Booking
	if b.CourtName != "Court 1" || b.SlotDate != d1 || !b.BallPicker || b.SlotPrice != 500 || b.Payment != 600.5 ||
		b.BallPickerFee == nil || *b.BallPickerFee != 100.5 || !strings.HasPrefix(b.BookingCode, "PDL-") ||
		time.Since(b.CreatedAt).Abs() > time.Minute {
		t.Errorf("wrong booking: %+v", b)
	}
	if first.Data.NewBalance == nil || *first.Data.NewBalance != 1399.5 || e.balance(student) != 1399.5 {
		t.Errorf("wrong balance: %v", first.Data.NewBalance)
	}
	if e.count(`SELECT count(*) FROM giki_padel.paddle_booking b JOIN giki_padel.paddle_slots s ON s.slot_id=b.paddle_slot_id
		WHERE b.booking_id=$1 AND b.user_id=$2 AND b.payment=600.50 AND b.ball_picker AND s.availability_status='BOOKED'`, b.BookingID, student) != 1 {
		t.Error("booking or slot not saved correctly")
	}
	if h := e.lastTransaction(student); h.Type != "PADEL_BOOKING" || h.ReferenceID != b.BookingID.String() || h.Amount != -600.5 ||
		!strings.Contains(h.Description, "ball picker") {
		t.Errorf("wrong history entry: %+v", h)
	}
	if e.count(`SELECT count(*) FROM giki_wallet.transactions WHERE reference_id=$1 AND tag='PADDLE'`, b.BookingID.String()) != 1 {
		t.Error("payment not tagged as padel")
	}

	e.wantError(e.book(student, slotBody("Court 1", d1, "18:00", "19:00", false)), 409, "ALREADY_BOOKED_TODAY")
	e.wantError(e.book(second, slotBody("Court 1", d1, "17:00", "18:00", false)), 409, "SLOT_TAKEN")
	e.wantError(e.book(second, slotBody("Court 1", e.day(-1), "17:00", "18:00", false)), 409, "SLOT_IN_PAST")
	e.wantError(e.book(second, slotBody("Court 9", d1, "17:00", "18:00", false)), 404, "SLOT_NOT_FOUND")
	e.wantError(e.book(second, slotBody("Court 1", d1, "17:00", "19:00", false)), 400, "INVALID_SLOT")
	e.wantError(e.book(second, slotBody("Court 1", "31-12-2026", "17:00", "18:00", false)), 400, "INVALID_SLOT")
	e.wantError(e.book(second, slotBody("", d1, "17:00", "18:00", false)), 400, "INVALID_SLOT")
	e.wantError(e.book(second, `{"court_name":"Court 1","slot_date":"`+d1+`"}`), 400, "INVALID_SLOT")
	e.wantError(e.book(second, `{`), 400, "INVALID_JSON")
	if got := e.send("", slotBody("Court 2", d1, "17:00", "18:00", false)); got.Status != 401 {
		t.Errorf("no token: got %d", got.Status)
	}

	// A refused payment leaves nothing behind and the slot stays bookable.
	e.wantError(e.book(poor, slotBody("Court 2", d1, "17:00", "18:00", false)), 409, "INSUFFICIENT_BALANCE")
	if e.count(`SELECT count(*) FROM giki_padel.paddle_booking WHERE user_id=$1`, poor) != 0 || e.balance(poor) != 499.99 {
		t.Error("failed payment left a booking or changed the balance")
	}
	other := e.book(second, slotBody("Court 2", d1, "17:00", "18:00", false))
	if other.Status != 201 || other.Data.Booking.Payment != 500 || other.Data.Booking.BallPickerFee != nil {
		t.Errorf("same time on another court: %+v", other)
	}
	if got := e.book(student, slotBody("Court 1", d2, "17:00", "18:00", false)); got.Status != 201 {
		t.Errorf("another day: %+v", got)
	}

	// The charge can be refunded, and a cancelled booking frees the day and slot.
	tx, err := e.pool.Begin(ctx)
	e.must(err)
	e.must(e.wallets.RefundPadelBooking(ctx, tx, b.BookingID, student, 60050))
	e.must(tx.Commit(ctx))
	e.exec(`UPDATE giki_padel.paddle_booking SET is_cancelled=true WHERE booking_id=$1`, b.BookingID)
	e.exec(`UPDATE giki_padel.paddle_slots SET availability_status='FREE'
		WHERE slot_id=(SELECT paddle_slot_id FROM giki_padel.paddle_booking WHERE booking_id=$1)`, b.BookingID)
	if got := e.book(student, slotBody("Court 1", d1, "17:00", "18:00", false)); got.Status != 201 {
		t.Errorf("rebooking after cancellation: %+v", got)
	}

	// Without a usable price nothing is booked.
	e.exec(`UPDATE giki_wallet.system_configs SET value='abc' WHERE key='PADEL_SLOT_PRICE_PAISA'`)
	e.wantError(e.book(second, slotBody("Court 1", d1, "18:00", "19:00", false)), 500, "PADEL_PRICE_NOT_CONFIGURED")
}

func TestPadelBookingConcurrent(t *testing.T) {
	e := newBookingEnv(t)
	date := e.day(1)
	starts := []string{"08:00", "09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00"}
	for i, start := range starts {
		end := "18:00"
		if i+1 < len(starts) {
			end = starts[i+1]
		}
		e.slot("Court 1", date, start, end)
		e.slot("Court 2", date, start, end)
	}

	race := func(n int, call func(i int) bookingReply) map[string]int {
		var wg sync.WaitGroup
		var mu sync.Mutex
		results := map[string]int{}
		for i := range n {
			wg.Add(1)
			go func() {
				defer wg.Done()
				got := call(i)
				mu.Lock()
				defer mu.Unlock()
				if got.Status == 201 {
					results["OK"]++
				} else {
					results[got.Error.Code]++
				}
			}()
		}
		wg.Wait()
		return results
	}

	// Many users, one slot.
	users := make([]uuid.UUID, 30)
	for i := range users {
		users[i] = e.user(100000)
	}
	got := race(len(users), func(i int) bookingReply {
		return e.book(users[i], slotBody("Court 1", date, "08:00", "09:00", false))
	})
	if got["OK"] != 1 || got["SLOT_TAKEN"] != len(users)-1 {
		t.Errorf("one slot: %v", got)
	}

	// One user, many slots on the same day.
	greedy := e.user(1000000)
	got = race(9, func(i int) bookingReply {
		end := "18:00"
		if i+2 < len(starts) {
			end = starts[i+2]
		}
		return e.book(greedy, slotBody("Court 2", date, starts[i+1], end, false))
	})
	if got["OK"] != 1 || got["ALREADY_BOOKED_TODAY"] != 8 {
		t.Errorf("one user: %v", got)
	}
	if e.balance(greedy) != 9500 {
		t.Errorf("user charged more than once: %v", e.balance(greedy))
	}

	if n := e.count(`SELECT count(*) FROM giki_padel.paddle_booking`); n != 2 {
		t.Errorf("want 2 bookings, got %d", n)
	}
	revenue, err := e.wallets.GetSystemWalletBalance(context.Background(), wallet.PadelSystemWallet, wallet.SystemWalletRevenue)
	e.must(err)
	if revenue != 1000 {
		t.Errorf("want 1000 revenue, got %v", revenue)
	}
}

func TestPadelPrices(t *testing.T) {
	e := newBookingEnv(t)
	student := e.user(0)
	get := func(authorization string) (int, string) {
		req := httptest.NewRequest("GET", "/padel/prices", nil)
		if authorization != "" {
			req.Header.Set("Authorization", authorization)
		}
		rec := httptest.NewRecorder()
		e.server.Router.ServeHTTP(rec, req)
		return rec.Code, rec.Body.String()
	}
	want := func(prices string) {
		t.Helper()
		if code, body := get(e.token(student)); code != 200 || !strings.Contains(body, prices) {
			t.Errorf("want %s, got %d %s", prices, code, body)
		}
	}

	want(`"data":{"slot_price":500,"ball_picker_fee":0}`)

	// What an admin saves on the settings page applies straight away.
	configs := config_management.NewService(e.pool)
	e.must(configs.UpdateConfig(context.Background(), config_management.PadelBallPickerFeePaisaKey, "10050"))
	want(`"data":{"slot_price":500,"ball_picker_fee":100.5}`)

	e.must(configs.UpdateConfig(context.Background(), config_management.PadelSlotPricePaisaKey, "-1"))
	if code, body := get(e.token(student)); code != 500 || !strings.Contains(body, "PADEL_PRICE_NOT_CONFIGURED") {
		t.Errorf("bad price: got %d %s", code, body)
	}
	if code, _ := get(""); code != 401 {
		t.Errorf("no token: got %d", code)
	}
}
