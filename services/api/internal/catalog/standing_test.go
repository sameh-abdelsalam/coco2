package catalog

import "testing"

// The pages read a product again when what they say of it changes, not at every piece sold.
func TestStanding(t *testing.T) {
	for _, c := range []struct {
		before, after int
		changed       bool
	}{{9, 8, false}, {6, 5, true}, {5, 2, false}, {1, 0, true}, {0, 7, true}} {
		if got := standing(c.before) != standing(c.after); got != c.changed {
			t.Errorf("%d to %d: changed %v", c.before, c.after, got)
		}
	}
}
