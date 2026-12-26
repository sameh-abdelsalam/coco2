package orders

import (
	"testing"
	"time"
)

// A busy campaign is many different buyers; a script repeats a device, an address or its speed.
func TestAlike(t *testing.T) {
	for name, c := range map[string]struct {
		n, devices, places, fast int
		want                     bool
	}{
		"campaign":              {200, 150, 190, 5, false},
		"campaign, shared nets": {200, 110, 195, 20, false},
		"one device":            {60, 1, 60, 0, true},
		"one address":           {60, 60, 4, 0, true},
		"machine speed":         {60, 60, 60, 60, true},
	} {
		if got := alike(c.n, c.devices, c.places, c.fast); got != c.want {
			t.Errorf("%s: %v", name, got)
		}
	}
}

// An answer near turning into a wave is asked again in a second; one far from it, later.
func TestWaveAnswerLife(t *testing.T) {
	for name, c := range map[string]struct {
		n, devices, places, fast int
		want                     time.Duration
	}{
		"small rush":           {60, 60, 60, 0, time.Second},
		"big, varied":          {3000, 3000, 3000, 0, 10 * time.Second},
		"big, near fast limit": {3000, 3000, 3000, 960, time.Second},
		"big, near one device": {3000, 1510, 3000, 0, time.Second},
		"big, few addresses":   {3000, 3000, 2010, 0, time.Second},
	} {
		if got := (waveAnswer{room: room(c.n, c.devices, c.places, c.fast)}).life(); got != c.want {
			t.Errorf("%s: %v, want %v", name, got, c.want)
		}
	}
	if got := (waveAnswer{is: true}).life(); got != time.Second {
		t.Errorf("a wave: %v", got)
	}
}
