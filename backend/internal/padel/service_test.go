package padel

import (
	"testing"
	"time"
)

func TestCanCancel(t *testing.T) {
	start := time.Date(2026, 12, 30, 17, 0, 0, 0, time.UTC)
	tests := []struct {
		name string
		now  time.Time
		want bool
	}{
		{"day before", start.Add(-24 * time.Hour), true},
		{"just over 3 hours", start.Add(-3*time.Hour - time.Second), true},
		{"exactly 3 hours", start.Add(-3 * time.Hour), true},
		{"just under 3 hours", start.Add(-3*time.Hour + time.Second), false},
		{"started", start.Add(time.Minute), false},
	}
	for _, tt := range tests {
		if got := canCancel(start, tt.now); got != tt.want {
			t.Errorf("%s: got %v, want %v", tt.name, got, tt.want)
		}
	}
}
