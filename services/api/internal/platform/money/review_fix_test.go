package money

import (
	"math"
	"testing"
)

func TestFromEGPAndPercentEdges(t *testing.T) {
	if FromEGP(math.NaN()) != 0 || FromEGP(math.Inf(1)) != Piasters(math.MaxInt64) {
		t.Fatal("non-finite amount not clamped")
	}
	if got := Piasters(35050).Percent(1000); got != 3500 {
		t.Fatalf("percent = %d", got)
	}
	if got := Piasters(math.MinInt64).Format(); got == "" {
		t.Fatal("empty format")
	}
}
