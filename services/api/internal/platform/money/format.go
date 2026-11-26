package money

import (
	"strconv"
	"strings"
)

// Currency is the store currency shown after every amount: Egyptian pound.
const Currency = "ج.م"

// Format writes the amount the way the dashboard's formatMoney does: thousands separated by
// commas, piasters only when there are any ("1,250 ج.م", "350.5 ج.م", "-20 ج.م").
func (p Piasters) Format() string {
	n := int64(p)
	sign := ""
	if n < 0 {
		sign, n = "-", -n
	}
	whole := strconv.FormatInt(n/100, 10)
	var b strings.Builder
	for i, r := range whole {
		if i > 0 && (len(whole)-i)%3 == 0 {
			b.WriteByte(',')
		}
		b.WriteRune(r)
	}
	if frac := n % 100; frac != 0 {
		b.WriteString(strings.TrimRight("."+strconv.FormatInt(100+frac, 10)[1:], "0"))
	}
	return sign + b.String() + " " + Currency
}
