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
