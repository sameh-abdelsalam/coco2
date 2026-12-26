package orders

import (
	"fmt"
	"time"
)

// shortestDayWait: a wait of days that ends at a chosen hour never lasts less, so a request that
// reached the customer at 11 PM is not cancelled at 1 AM.
const shortestDayWait = 6 * time.Hour

// waitEnds is when a wait of hours after start is over. at (0-23, store time; nil: none) fits a wait
// of whole days only: «بعد يوم، الساعة 4 PM» is 4 PM of the next day whatever the hour it started
// (owner, 2026-12-26).
func waitEnds(start time.Time, hours float64, at *int, loc *time.Location) time.Time {
	days, whole := wholeDays(hours)
	if !whole || at == nil {
		return start.Add(time.Duration(hours * float64(time.Hour)))
	}
	s := start.In(loc)
	end := time.Date(s.Year(), s.Month(), s.Day()+days, *at, 0, 0, 0, loc)
	if end.Sub(start) < shortestDayWait {
		end = time.Date(s.Year(), s.Month(), s.Day()+days+1, *at, 0, 0, 0, loc)
	}
	return end
}

// shortestWait is the least waitEnds can add to a start, for the searches that load only the orders
// whose time may be over (an hour less for the clock change).
func shortestWait(hours float64, at *int) time.Duration {
	d := time.Duration(hours * float64(time.Hour))
	if _, whole := wholeDays(hours); whole && at != nil {
		return max(d-25*time.Hour, shortestDayWait)
	}
	return d
}

func wholeDays(hours float64) (int, bool) {
	days := int(hours) / 24
	return days, days > 0 && hours == float64(days*24)
}

// waitText is a wait in words: «6 ساعات», «يومين», «3 أيام، الساعة 4 PM».
func waitText(hours int, at *int) string {
	days, whole := wholeDays(float64(hours))
	if !whole {
		return hoursText(hours)
	}
	text := fmt.Sprintf("%d يومًا", days)
	switch {
	case days == 1:
		text = "يوم واحد"
	case days == 2:
		text = "يومين"
	case days <= 10:
		text = fmt.Sprintf("%d أيام", days)
	}
	if at == nil {
		return text
	}
	half := "AM"
	if *at >= 12 {
		half = "PM"
	}
	return fmt.Sprintf("%s، الساعة %d %s", text, (*at+11)%12+1, half)
}

// hourOfDay keeps a saved hour only when it is one.
func hourOfDay(at *int) *int {
	if at == nil || *at < 0 || *at > 23 {
		return nil
	}
	return at
}
