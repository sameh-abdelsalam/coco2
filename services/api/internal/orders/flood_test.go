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

// A small rush is looked at every second; a big one, which nothing turns quickly, less often.
func TestKeepWave(t *testing.T) {
	for n, want := range map[int]time.Duration{30: time.Second, 300: time.Second, 1500: 5 * time.Second, 9000: 10 * time.Second} {
		if got := keepWave(n); got != want {
			t.Errorf("%d orders: %v, want %v", n, got, want)
		}
	}
}
