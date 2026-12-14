package collections

import (
	"testing"

	"coco/services/api/internal/platform/money"
)

func TestSplitRemittance(t *testing.T) {
	cases := []struct {
		amounts       []money.Piasters
		arrived, fees money.Piasters
	}{
		{[]money.Piasters{10000}, 9500, 500},
		{[]money.Piasters{10000, 30000}, 38000, 2000},
		{[]money.Piasters{10001, 10001, 10001}, 29000, 1000},
		{[]money.Piasters{0, 0}, 0, 0},
	}
	for _, c := range cases {
		arr, fee := SplitRemittance(c.amounts, c.arrived, c.fees)
		var sa, sf money.Piasters
		for i := range c.amounts {
			sa += arr[i]
			sf += fee[i]
		}
		if sa != c.arrived || sf != c.fees {
			t.Errorf("%v: shares add to %d/%d, want %d/%d", c.amounts, sa, sf, c.arrived, c.fees)
		}
	}
	// Two orders of 100 and 300 pounds, 380 arrived with 20 fees: each line gets its own share.
	arr, fee := SplitRemittance([]money.Piasters{10000, 30000}, 38000, 2000)
	if arr[0] != 9500 || fee[0] != 500 || arr[1] != 28500 || fee[1] != 1500 {
		t.Errorf("shares %v %v", arr, fee)
	}
}

// Very large batches share exactly, without int64 overflow wrapping a share negative.
func TestSplitRemittanceHugeAmounts(t *testing.T) {
	arr, fee := SplitRemittance([]money.Piasters{4_000_000_000_000, 4_000_000_000_000}, 7_600_000_000_000, 400_000_000_000)
	if arr[0] != 3_800_000_000_000 || arr[1] != 3_800_000_000_000 || fee[0] != 200_000_000_000 || fee[1] != 200_000_000_000 {
		t.Fatalf("shares %v %v", arr, fee)
	}
}

// No line is remitted more than it collected: two lines of 1 piaster, 1 arrived and 1 in fees,
// used to put both on the last line and leave the first short.
func TestSplitRemittanceNeverOverLine(t *testing.T) {
	cases := []struct {
		amounts       []money.Piasters
		arrived, fees money.Piasters
	}{
		{[]money.Piasters{1, 1}, 1, 1},
		{[]money.Piasters{2, 2, 2, 2, 1}, 8, 0},
		{[]money.Piasters{100, 1, 1}, 50, 50},
		{[]money.Piasters{3, 3, 3}, 4, 4},
		{[]money.Piasters{1, 10000}, 9999, 1},
	}
	for _, c := range cases {
		arr, fee := SplitRemittance(c.amounts, c.arrived, c.fees)
		var sa, sf money.Piasters
		for i := range c.amounts {
			sa += arr[i]
			sf += fee[i]
			if arr[i] < 0 || fee[i] < 0 || arr[i]+fee[i] > c.amounts[i] {
				t.Errorf("%v arrived %d fees %d: line %d got %d+%d", c.amounts, c.arrived, c.fees, i, arr[i], fee[i])
			}
		}
		if sa != c.arrived || sf != c.fees {
			t.Errorf("%v: shares add to %d/%d, want %d/%d", c.amounts, sa, sf, c.arrived, c.fees)
		}
	}
}
