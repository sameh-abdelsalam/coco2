package orders

import "testing"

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
