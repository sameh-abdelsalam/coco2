package orders

import (
	"testing"
	"time"
)

func TestWaitEnds(t *testing.T) {
	loc, err := time.LoadLocation("Africa/Cairo")
	if err != nil {
		t.Fatal(err)
	}
	day := func(d, h, m int) time.Time { return time.Date(2026, 12, d, h, m, 0, 0, loc) }
	hour := func(h int) *int { return &h }
	for name, c := range map[string]struct {
		start time.Time
		hours float64
		at    *int
		want  time.Time
	}{
		"hours":                             {day(20, 10, 0), 6, nil, day(20, 16, 0)},
		"half an hour":                      {day(20, 10, 0), 0.5, nil, day(20, 10, 30)},
		"two days, same time":               {day(20, 10, 0), 48, nil, day(22, 10, 0)},
		"a day, at 4 PM":                    {day(20, 10, 0), 24, hour(16), day(21, 16, 0)},
		"a day, at 4 PM, asked in evening":  {day(20, 22, 0), 24, hour(16), day(21, 16, 0)},
		"never two hours after the request": {day(20, 23, 0), 24, hour(1), day(22, 1, 0)},
		"an hour of day needs whole days":   {day(20, 10, 0), 6, hour(16), day(20, 16, 0)},
	} {
		got := waitEnds(c.start.UTC(), c.hours, c.at, loc)
		if !got.Equal(c.want) {
			t.Errorf("%s: %s, want %s", name, got.In(loc), c.want)
		}
		if got.Before(c.start.Add(shortestWait(c.hours, c.at))) {
			t.Errorf("%s: ends before the shortest wait, so the search would miss it", name)
		}
	}
	for want, c := range map[string]struct {
		hours int
		at    *int
	}{"6 ساعات": {6, nil}, "يوم واحد": {24, nil}, "يومين": {48, nil}, "3 أيام، الساعة 4 PM": {72, hour(16)}, "يوم واحد، الساعة 12 AM": {24, hour(0)}, "30 ساعة": {30, hour(5)}} {
		if got := waitText(c.hours, c.at); got != want {
			t.Errorf("waitText = %q, want %q", got, want)
		}
	}
}
