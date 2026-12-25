package padel

import (
	"errors"
	"testing"
	"time"
)

func TestParseDateRange(t *testing.T) {
	// Saturday 12 Dec 2026, so the Monday of that week is 7 Dec 2026
	now := time.Date(2026, 12, 12, 15, 30, 0, 0, time.UTC)

	tests := []struct {
		name      string
		start     string
		end       string
		wantStart string
		wantEnd   string
		wantErr   error
	}{
		{"no params uses current week", "", "", "2026-12-07", "2026-12-13", nil},
		{"only start gives 7 days", "2026-12-14", "", "2026-12-14", "2026-12-20", nil},
		{"explicit 7 days", "2026-12-14", "2026-12-20", "2026-12-14", "2026-12-20", nil},
		{"single day is allowed", "2026-12-14", "2026-12-14", "2026-12-14", "2026-12-14", nil},
		{"8 days is too long", "2026-12-14", "2026-12-21", "", "", ErrRangeTooLong},
		{"end before start", "2026-12-14", "2026-12-13", "", "", ErrEndBeforeStart},
		{"bad start format", "14-12-2026", "", "", "", ErrInvalidStartDate},
		{"timestamp not accepted", "2026-12-14T00:00:00Z", "", "", "", ErrInvalidStartDate},
		{"bad end format", "2026-12-14", "tomorrow", "", "", ErrInvalidEndDate},
		{"crosses month and year", "2026-12-28", "2027-01-03", "2026-12-28", "2027-01-03", nil},
		{"leap day", "2028-02-26", "2028-03-03", "2028-02-26", "2028-03-03", nil},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			start, end, err := parseDateRange(tc.start, tc.end, now)
			if !errors.Is(err, tc.wantErr) {
				t.Fatalf("error = %v, want %v", err, tc.wantErr)
			}
			if tc.wantErr != nil {
				return
			}
			if got := start.Format(dateLayout); got != tc.wantStart {
				t.Errorf("start = %s, want %s", got, tc.wantStart)
			}
			if got := end.Format(dateLayout); got != tc.wantEnd {
				t.Errorf("end = %s, want %s", got, tc.wantEnd)
			}
		})
	}
}

func TestDefaultWeekOnSundayAndMonday(t *testing.T) {
	sunday := time.Date(2026, 12, 13, 23, 59, 0, 0, time.UTC)
	monday := time.Date(2026, 12, 14, 0, 1, 0, 0, time.UTC)

	s1, _, _ := parseDateRange("", "", sunday)
	s2, _, _ := parseDateRange("", "", monday)

	if s1.Format(dateLayout) != "2026-12-07" {
		t.Errorf("Sunday should belong to the week starting 2026-12-07, got %s", s1.Format(dateLayout))
	}
	if s2.Format(dateLayout) != "2026-12-14" {
		t.Errorf("Monday should start a new week 2026-12-14, got %s", s2.Format(dateLayout))
	}
}
