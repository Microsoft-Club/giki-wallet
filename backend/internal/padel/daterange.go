package padel

import "time"

const (
	dateLayout   = "2006-01-02"
	maxRangeDays = 7
)

// parseDateRange returns an INCLUSIVE range (both dates are included).
//   - start_date missing -> Monday of the current week
//   - end_date missing   -> start_date + 6 days (7 days in total)
//   - end before start, or more than 7 days -> error (HTTP 400)
func parseDateRange(startStr, endStr string, now time.Time) (time.Time, time.Time, error) {
	var start time.Time

	if startStr == "" {
		daysSinceMonday := (int(now.Weekday()) + 6) % 7
		start = time.Date(now.Year(), now.Month(), now.Day()-daysSinceMonday, 0, 0, 0, 0, time.UTC)
	} else {
		t, err := time.Parse(dateLayout, startStr)
		if err != nil {
			return time.Time{}, time.Time{}, ErrInvalidStartDate
		}
		start = t
	}

	end := start.AddDate(0, 0, maxRangeDays-1)
	if endStr != "" {
		t, err := time.Parse(dateLayout, endStr)
		if err != nil {
			return time.Time{}, time.Time{}, ErrInvalidEndDate
		}
		end = t
	}

	if end.Before(start) {
		return time.Time{}, time.Time{}, ErrEndBeforeStart
	}
	if end.Sub(start) > (maxRangeDays-1)*24*time.Hour {
		return time.Time{}, time.Time{}, ErrRangeTooLong
	}

	return start, end, nil
}
