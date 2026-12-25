package padel

import (
	"net/http"

	"github.com/hash-walker/giki-wallet/internal/common/errors"
)

var (
	ErrInvalidStartDate = errors.New("INVALID_START_DATE", http.StatusBadRequest, "start_date must be in YYYY-MM-DD format")
	ErrInvalidEndDate   = errors.New("INVALID_END_DATE", http.StatusBadRequest, "end_date must be in YYYY-MM-DD format")
	ErrEndBeforeStart   = errors.New("INVALID_DATE_RANGE", http.StatusBadRequest, "end_date cannot be before start_date")
	ErrRangeTooLong     = errors.New("DATE_RANGE_TOO_LONG", http.StatusBadRequest, "date range cannot be more than 7 days")
)
