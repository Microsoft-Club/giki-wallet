package wallet

import (
	"context"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestHistoryPage(t *testing.T) {
	tests := []struct {
		query      string
		page, size int
	}{
		{"", 1, 100},
		{"?page=2", 2, 100},
		{"?page=3&page_size=20", 3, 20},
		{"?page_size=5000", 1, 100},
		{"?page=-1&page_size=abc", 1, 20},
		{"?page=9999999999&page_size=100", 21474836, 100},
	}
	for _, tt := range tests {
		page, size := historyPage(httptest.NewRequest("GET", "/wallet/history"+tt.query, nil))
		if page != tt.page || size != tt.size {
			t.Errorf("%q: got page %d size %d, want %d and %d", tt.query, page, size, tt.page, tt.size)
		}
	}
}

func TestHistoryType(t *testing.T) {
	tests := []struct{ txnType, tag, want string }{
		{"REFUND", "PADDLE", "PADEL_REFUND"},
		{"REFUND", "TRANSPORT", "REFUND"},
		{"REFUND", "", "REFUND"},
		{"PADEL_BOOKING", "PADDLE", "PADEL_BOOKING"},
		{"JAZZCASH_DEPOSIT", "TRANSPORT", "JAZZCASH_DEPOSIT"},
	}
	for _, tt := range tests {
		if got := historyType(tt.txnType, tt.tag); got != tt.want {
			t.Errorf("%s/%s: got %s, want %s", tt.txnType, tt.tag, got, tt.want)
		}
	}
}

// historyTestDB creates a throwaway database with the migrations the wallet
// history needs.
func historyTestDB(t *testing.T) *pgxpool.Pool {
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
	name := "history_" + strings.ReplaceAll(uuid.NewString(), "-", "")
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
	pool, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	for _, migration := range []string{
		"001_wallet_init", "002_users", "005_wallets", "012_system_audit_logs", "019_fix_wallet_race_condition",
		"020_prevent_ledger_corruption", "021_fix_ledger_balance_ordering", "026_padel",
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

func TestUserHistoryPadel(t *testing.T) {
	ctx := context.Background()
	pool := historyTestDB(t)
	svc := NewService(pool, "test-ledger")
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	exec := func(query string, args ...any) {
		t.Helper()
		_, err := pool.Exec(ctx, query, args...)
		must(err)
	}

	student, other := uuid.New(), uuid.New()
	exec(`INSERT INTO giki_wallet.users(id,name,email,phone_number,password_hash,user_type,is_active,is_verified)
		VALUES($1,'student','s@test','1','x','STUDENT',true,true),($2,'other','o@test','2','x','STUDENT',true,true)`, student, other)

	personal, err := svc.GetOrCreateWallet(ctx, nil, student)
	must(err)
	liability, err := svc.GetSystemWalletByName(ctx, GikiWallet, SystemWalletLiability)
	must(err)
	revenue, err := svc.GetSystemWalletByName(ctx, "Padel Revenue", SystemWalletRevenue)
	must(err)

	must(svc.ExecuteTransaction(ctx, nil, liability, personal.ID, 500000, "JAZZCASH_DEPOSIT", "topup-1", "Top up"))

	book := func(owner uuid.UUID, start, end string) uuid.UUID {
		t.Helper()
		slot, id := uuid.New(), uuid.New()
		exec(`INSERT INTO giki_padel.paddle_slots VALUES($1,$2::text::time,$3::text::time,'2026-12-30','BOOKED')`, slot, start, end)
		exec(`INSERT INTO giki_padel.paddle_booking(booking_id,paddle_slot_id,user_id,payment,ball_picker)
			VALUES($1,$2,$3,500.50,true)`, id, slot, owner)
		must(svc.ExecuteTransaction(ctx, nil, personal.ID, revenue, 50050, "PADEL_BOOKING", id.String(), "Padel slot"))
		return id
	}
	cancel := func(id uuid.UUID, refund, byAdmin bool) {
		t.Helper()
		exec(`UPDATE giki_padel.paddle_booking SET is_cancelled = true WHERE booking_id = $1`, id)
		if refund {
			tx, err := pool.Begin(ctx)
			must(err)
			must(svc.RefundPadelBooking(ctx, tx, id, student, 50050))
			must(tx.Commit(ctx))
		}
		if byAdmin {
			exec(`INSERT INTO giki_wallet.system_audit_logs(action,target_id,ip_address,status)
				VALUES('ADMIN_CANCEL_PADEL_BOOKING',$1,'127.0.0.1','SUCCESS')`, id)
		}
	}

	active := book(student, "17:00", "18:00")
	userRefunded := book(student, "18:00", "19:00")
	cancel(userRefunded, true, false)
	adminRefunded := book(student, "19:00", "20:00")
	cancel(adminRefunded, true, true)
	noRefund := book(student, "20:00", "21:00")
	cancel(noRefund, false, true)
	foreign := book(other, "21:00", "22:00") // ledger row points at someone else's booking
	must(svc.ExecuteTransaction(ctx, nil, revenue, personal.ID, 100, "REFUND", "ticket-1", "Ticket refund"))

	items, err := svc.GetUserHistory(ctx, student, 1, 100)
	must(err)

	type want struct {
		txnType   string
		ref       string
		amount    float64
		status    PadelBookingStatus
		cancelled string
	}
	expected := []want{ // newest first
		{"REFUND", "ticket-1", 1, "", ""},
		{"PADEL_BOOKING", foreign.String(), -500.5, "", ""},
		{"PADEL_BOOKING", noRefund.String(), -500.5, PadelBookingCancelled, "ADMIN"},
		{"PADEL_ADMIN_REFUND", adminRefunded.String(), 500.5, PadelBookingRefunded, "ADMIN"},
		{"PADEL_BOOKING", adminRefunded.String(), -500.5, PadelBookingRefunded, "ADMIN"},
		{"PADEL_REFUND", userRefunded.String(), 500.5, PadelBookingRefunded, "USER"},
		{"PADEL_BOOKING", userRefunded.String(), -500.5, PadelBookingRefunded, "USER"},
		{"PADEL_BOOKING", active.String(), -500.5, PadelBookingConfirmed, ""},
		{"JAZZCASH_DEPOSIT", "topup-1", 5000, "", ""},
	}
	if len(items) != len(expected) {
		t.Fatalf("got %d entries, want %d", len(items), len(expected))
	}
	for i, w := range expected {
		got := want{txnType: items[i].Type, ref: items[i].ReferenceID, amount: items[i].Amount}
		if b := items[i].PadelBooking; b != nil {
			got.status = b.Status
			if b.CancelledBy != nil {
				got.cancelled = *b.CancelledBy
			}
		}
		if got != w {
			t.Errorf("entry %d: got %+v, want %+v", i, got, w)
		}
	}

	booking := items[7].PadelBooking
	if booking == nil {
		t.Fatal("active booking has no slot details")
	}
	start, err := booking.StartTime.MarshalJSON()
	must(err)
	if booking.SlotDate != "2026-12-30" || string(start) != `"17:00:00"` || !booking.BallPicker {
		t.Errorf("wrong slot details: %+v start %s", booking, start)
	}

	second, err := svc.GetUserHistory(ctx, student, 2, 4)
	must(err)
	if len(second) != 4 || second[0].ID != items[4].ID {
		t.Errorf("page 2 does not continue from page 1")
	}
	none, err := svc.GetUserHistory(ctx, other, 1, 100)
	must(err)
	if len(none) != 0 {
		t.Errorf("another user sees %d entries", len(none))
	}
}
