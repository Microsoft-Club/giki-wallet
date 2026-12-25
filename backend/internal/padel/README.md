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
make sqlc-generate     # replaces internal/padel/padel_db with real sqlc output
go build ./...
go test ./internal/padel/...
```

Note: `padel_db/` currently holds a hand-written placeholder with the same shape as sqlc output.
