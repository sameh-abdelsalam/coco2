// Package money holds amounts as whole piasters so no rounding error can enter a balance.
// The dashboard speaks in Egyptian pounds, so JSON reads and writes pounds (for example 350.5)
// while Go code and PostgreSQL only ever see integers.
package money

import (
	"encoding/json"
	"math"
	"math/big"
	"strconv"
)

// Piasters is an amount of money in 1/100 of an Egyptian pound.
type Piasters int64

// FromEGP converts pounds to piasters, rounding to the nearest piaster.
func FromEGP(egp float64) Piasters {
	if math.IsNaN(egp) {
		return 0
	}
	if egp > float64(math.MaxInt64)/100 {
		return Piasters(math.MaxInt64)
	}
	if egp < float64(math.MinInt64)/100 {
		return Piasters(math.MinInt64)
	}
	return Piasters(math.Round(egp * 100))
}

// EGP returns the amount in pounds, for display and JSON only.
func (p Piasters) EGP() float64 {
	return float64(p) / 100
}

// Percent returns pct percent of p, where pct is in hundredths of a percent
// (1000 = 10%), rounded to the nearest whole pound as the dashboard does.
func (p Piasters) Percent(pctHundredths int64) Piasters {
	// Integer arithmetic (big only for the product) so large amounts keep every piaster.
	prod := new(big.Int).Mul(big.NewInt(int64(p)), big.NewInt(pctHundredths))
	// Divide by 10000*100 (percent, then whole pounds), rounding half away from zero.
	den := big.NewInt(1_000_000)
	half := big.NewInt(500_000)
	if prod.Sign() < 0 {
		prod.Sub(prod, half)
	} else {
		prod.Add(prod, half)
	}
	pounds := new(big.Int).Quo(prod, den)
	pounds.Mul(pounds, big.NewInt(100))
	if !pounds.IsInt64() {
		if pounds.Sign() < 0 {
			return Piasters(math.MinInt64)
		}
		return Piasters(math.MaxInt64)
	}
	return Piasters(pounds.Int64())
}

// MarshalJSON writes the amount in pounds.
func (p Piasters) MarshalJSON() ([]byte, error) {
	return []byte(strconv.FormatFloat(p.EGP(), 'f', -1, 64)), nil
}

// UnmarshalJSON reads an amount given in pounds.
func (p *Piasters) UnmarshalJSON(b []byte) error {
	var egp float64
	if err := json.Unmarshal(b, &egp); err != nil {
		return err
	}
	*p = FromEGP(egp)
	return nil
}
