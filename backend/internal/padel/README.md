# Padel module

## GET /padel/admin/slots  (admin only)

Returns every padel slot in a date range, with the active booking of each slot.

| Query param  | Required | Format       | Default                 |
|--------------|----------|--------------|-------------------------|
| `start_date` | no       | `YYYY-MM-DD` | Monday of current week  |
| `end_date`   | no       | `YYYY-MM-DD` | `start_date` + 6 days   |

Rules: both dates are inclusive, `end_date` cannot be before `start_date`, and the range cannot be more than 7 days.

Access: `PADEL_ADMIN` or `SUPER_ADMIN` (JWT `user_type`). No token gives 401, any other role gives 403.

| Case                              | Result            |
|-----------------------------------|-------------------|
| No token                          | 401               |
| STUDENT / EMPLOYEE token          | 403               |
| TRANSPORT_ADMIN / FINANCE_ADMIN   | 403               |
| PADEL_ADMIN / SUPER_ADMIN         | 200               |
| `start_date=14-12-2026`           | 400               |
| 8-day range                       | 400               |
| Week with no slots                | 200, `"slots": []`|
| Cancelled booking on a slot       | `"booking": null` |

## After pulling this branch

```bash
cd backend
make migrate-up        # runs 027_padel_indexes.sql
make sqlc-generate     # regenerate after query changes
go build ./...
go test ./internal/padel/...
```

## POST /padel/admin/bookings/{booking_id}/cancel

Send a bearer access token for an active, verified PADEL_ADMIN or SUPER_ADMIN.
Use the weekly grid's booking UUID. The reason (1–120 characters) and refund
choice are required. The optional message (up to 1000 characters) is recorded
in the admin audit log. Student message delivery requires a notification flow.

```json
{"reason":"Court maintenance","message":"Please rebook","refund_to_wallet":true}
```

Admins may cancel until the slot starts in APP_TIMEZONE, including within
three hours of play. A 200 response contains booking_id, slot_id, status
(CANCELLED) and refunded_minor (100 units per G-Bux) in data. Refresh the grid
after success. Invalid input returns 400, missing credentials 401, forbidden
roles 403, missing bookings 404 and conflicting booking or payment state 409.

The booking writer must record the total including add-ons in payment and
call wallet.ExecuteTransaction with PADEL_BOOKING, the canonical booking UUID
as reference, and the total in minor units from the owner's PERSONAL wallet
to a SYS_REVENUE wallet. This sets tag PADDLE. A paid refund requires this
exact transfer. Free bookings and explicit false skip the transfer.

For the PostgreSQL integration test, set PADEL_TEST_URL to a disposable
PostgreSQL server with CREATEDB privileges. Run
`go test -race ./internal/api -run TestAdminCancelPadel -count=1` from backend.
The test creates and drops a separate database for each run.
