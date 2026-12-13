package api

import (
	"context"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/hash-walker/giki-wallet/internal/audit"
	"github.com/hash-walker/giki-wallet/internal/auth"
	"github.com/hash-walker/giki-wallet/internal/padel"
	"github.com/hash-walker/giki-wallet/internal/wallet"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func padelTestDB(t *testing.T) *pgxpool.Pool {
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
	name := pgx.Identifier{"cancel_" + uuid.NewString()}.Sanitize()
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
	config.ConnConfig.Database = strings.Trim(name, `"`)
	pool, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	for _, migration := range []string{"001_wallet_init", "002_users", "005_wallets", "012_system_audit_logs", "019_fix_wallet_race_condition", "020_prevent_ledger_corruption", "021_fix_ledger_balance_ordering", "026_padel", "027_padel_indexes"} {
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

func TestAdminCancelPadel(t *testing.T) {
	ctx := context.Background()
	pool := padelTestDB(t)
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, query, args...); err != nil {
			t.Fatal(err)
		}
	}
	check := func(query string, args ...any) {
		t.Helper()
		var valid bool
		if err := pool.QueryRow(ctx, query, args...).Scan(&valid); err != nil || !valid {
			t.Fatalf("assertion failed: %s (%v)", query, err)
		}
	}
	loc, err := time.LoadLocation("Asia/Karachi")
	if err != nil {
		t.Fatal(err)
	}
	logs := audit.NewService(pool)
	wallets := wallet.NewService(pool, "test-ledger")
	login := auth.NewHandler(auth.NewService(pool, "test-secret", nil), logs, "")
	handler := padel.NewHandler(padel.NewService(pool, loc, wallets, logs))
	server := NewServer(nil, login, nil, nil, nil, nil, logs, nil, nil, nil, handler)
	server.MountRoutes()
	actor, student, slot, id := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	exec(`INSERT INTO giki_wallet.users(id,name,email,phone_number,password_hash,user_type,is_active,is_verified)
 VALUES($1,'admin','a@test','1','test','PADEL_ADMIN',true,true),($2,'student','s@test','2','test','STUDENT',true,true)`, actor, student)
	exec(`INSERT INTO giki_padel.paddle_slots VALUES($1,'12:00','13:00',CURRENT_DATE+2,'BOOKED')`, slot)
	exec(`INSERT INTO giki_padel.paddle_booking(booking_id,paddle_slot_id,user_id,payment,ball_picker)
 VALUES($1,$2,$3,525.25,true)`, id, slot, student)
	token := func(role string, expiry time.Duration) string {
		claims := auth.CustomClaims{UserType: role, RegisteredClaims: jwt.RegisteredClaims{Subject: actor.String(), ExpiresAt: jwt.NewNumericDate(time.Now().Add(expiry))}}
		signed, err := jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString([]byte("test-secret"))
		if err != nil {
			t.Fatal(err)
		}
		return "Bearer " + signed
	}
	admin := token(auth.RolePadelAdmin, time.Hour)
	body := `{"reason":"Maintenance","message":"Rebook tomorrow","refund_to_wallet":true}`
	send := func(key, header, payload string) *httptest.ResponseRecorder {
		request := httptest.NewRequest("POST", "/padel/admin/bookings/"+key+"/cancel", strings.NewReader(payload))
		request.Header.Set("Authorization", header)
		recorder := httptest.NewRecorder()
		server.Router.ServeHTTP(recorder, request)
		return recorder
	}
	expect := func(key, header, payload string, status int) {
		t.Helper()
		response := send(key, header, payload)
		if response.Code != status {
			t.Fatalf("want %d, got %d %s", status, response.Code, response.Body)
		}
	}
	key := id.String()
	expect(key, "", body, 401)
	expect(key, "Bearer invalid", body, 401)
	expect(key, token(auth.RolePadelAdmin, -time.Hour), body, 401)
	for _, role := range []string{"STUDENT", "EMPLOYEE", "TRANSPORT_ADMIN", "FINANCE_ADMIN", "SUPER_ADMIN"} {
		expect(key, token(role, time.Hour), body, 403)
	}
	exec("UPDATE giki_wallet.users SET is_active=false WHERE id=$1", actor)
	expect(key, admin, body, 403)
	exec("UPDATE giki_wallet.users SET is_active=true WHERE id=$1", actor)
	expect("bad-id", admin, body, 400)
	expect(uuid.NewString(), admin, body, 404)
	for _, invalid := range []string{"", `{}`, `{"reason":"test"}`, body + body, `{"reason":"x","refund_to_wallet":true,"amount":1}`} {
		expect(key, admin, invalid, 400)
	}
	expect(key, admin, body, 409) // missing debit
	exec("UPDATE giki_padel.paddle_slots SET availability_status='FREE'")
	expect(key, admin, strings.Replace(body, "true", "false", 1), 409)
	exec("UPDATE giki_padel.paddle_slots SET availability_status='BOOKED',slot_date=CURRENT_DATE-2")
	expect(key, admin, strings.Replace(body, "true", "false", 1), 409)
	// Admins can cancel inside the three-hour student cutoff, including near midnight.
	start := time.Now().In(loc).Add(time.Hour)
	day := start.Format("2006-01-02")
	exec("UPDATE giki_padel.paddle_slots SET slot_date=$1::text::date,start_time=$2::text::time,end_time='24:00'", day, start.Format("15:04"))
	payer, revenue := uuid.New(), uuid.New()
	exec(`INSERT INTO giki_wallet.wallets(id,user_id,type) VALUES ($1,$2,'PERSONAL'),($3,NULL,'SYS_REVENUE')`, payer, student, revenue)
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	if err := wallets.ExecuteTransaction(ctx, tx, revenue, payer, 60000, "TEST_FUND", "seed", "test"); err != nil {
		t.Fatal(err)
	}
	if err := wallets.ExecuteTransaction(ctx, tx, payer, revenue, 52525, "PADEL_BOOKING", key, "slot + picker"); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	exec("UPDATE giki_padel.paddle_booking SET payment=525")
	expect(key, admin, body, 409)
	exec("UPDATE giki_padel.paddle_booking SET payment=525.25")
	exec("UPDATE giki_padel.paddle_booking SET user_id=$1", actor)
	expect(key, admin, body, 409)
	exec("UPDATE giki_padel.paddle_booking SET user_id=$1", student)
	exec("INSERT INTO giki_wallet.transactions(type,reference_id,tag) VALUES('REFUND',$1,'PADDLE')", key)
	expect(key, admin, body, 409)
	exec("DELETE FROM giki_wallet.transactions WHERE type='REFUND' AND reference_id=$1", key)
	// Force a failure after both ledger entries have been written.
	exec("ALTER TABLE giki_wallet.system_audit_logs ADD CONSTRAINT fail_audit CHECK(false)")
	expect(key, admin, body, 500)
	check("SELECT NOT is_cancelled FROM giki_padel.paddle_booking")
	check("SELECT availability_status='BOOKED' FROM giki_padel.paddle_slots")
	check("SELECT count(*)=0 FROM giki_wallet.transactions WHERE type='REFUND'")
	exec("ALTER TABLE giki_wallet.system_audit_logs DROP CONSTRAINT fail_audit")
	responses := make(chan *httptest.ResponseRecorder, 10)
	for range cap(responses) {
		go func() { responses <- send(key, admin, body) }()
	}
	successes := 0
	for range cap(responses) {
		response := <-responses
		switch response.Code {
		case 200:
			successes++
			if !strings.Contains(response.Body.String(), `"refunded_minor":52525`) {
				t.Error(response.Body)
			}
		case 409:
			if !strings.Contains(response.Body.String(), "ALREADY_CANCELLED") {
				t.Error(response.Body)
			}
		default:
			t.Error(response.Code, response.Body)
		}
	}
	if successes != 1 {
		t.Fatalf("%d successful cancellations", successes)
	}
	check("SELECT is_cancelled FROM giki_padel.paddle_booking")
	check("SELECT availability_status='FREE' FROM giki_padel.paddle_slots")
	grid := httptest.NewRecorder()
	request := httptest.NewRequest("GET", "/padel/admin/slots?start_date="+day+"&end_date="+day, nil)
	request.Header.Set("Authorization", admin)
	server.Router.ServeHTTP(grid, request)
	if grid.Code != 200 || !strings.Contains(grid.Body.String(), `"booking":null`) || !strings.Contains(grid.Body.String(), `"free":1`) {
		t.Fatalf("weekly slots after cancellation: %d %s", grid.Code, grid.Body)
	}
	check(`SELECT count(*)=2 AND sum(l.amount)=0 AND bool_or(l.wallet_id=$1 AND l.amount=52525 AND l.balance_after=60000)
 FROM giki_wallet.transactions t JOIN giki_wallet.ledger l ON t.id=l.transaction_id
 WHERE t.type='REFUND' AND t.tag='PADDLE' AND t.reference_id=$2`, payer, key)
	check(`SELECT count(*)=1 FROM giki_wallet.system_audit_logs WHERE actor_id=$1 AND target_id=$2 AND details->>'reason'='Maintenance'`, actor, id)
	exec("UPDATE giki_wallet.users SET user_type='SUPER_ADMIN' WHERE id=$1", actor)
	for _, amount := range []int{0, 500} {
		replacement := uuid.New()
		exec("UPDATE giki_padel.paddle_slots SET availability_status='BOOKED'")
		exec("INSERT INTO giki_padel.paddle_booking(booking_id,paddle_slot_id,user_id,payment) VALUES($1,$2,$3,$4)", replacement, slot, student, amount)
		super := token(auth.RoleSuperAdmin, time.Hour)
		expect(key, super, body, 409)
		check("SELECT availability_status='BOOKED' FROM giki_padel.paddle_slots")
		payload := body
		if amount > 0 {
			payload = strings.Replace(body, "true", "false", 1)
		}
		expect(replacement.String(), super, payload, 200)
		check("SELECT count(*)=1 FROM giki_wallet.transactions WHERE type='REFUND'")
	}
}
