package collections

import (
	"math/big"
	"sort"

	"coco/services/api/internal/platform/money"
)

type CollectionItem struct {
	ID            string         `json:"id"`
	OrderID       string         `json:"orderId,omitempty"`
	OrderNumber   string         `json:"orderNumber"`
	CustomerName  string         `json:"customerName"`
	Holder        string         `json:"holder"`
	HolderType    string         `json:"holderType"` // company | courier
	Amount        money.Piasters `json:"amount"`
	Fees          money.Piasters `json:"fees"`
	Status        string         `json:"status"` // out_for_delivery | held | remitted | short
	CollectedAt   string         `json:"collectedAt,omitempty"`
	RemittedAt    string         `json:"remittedAt,omitempty"`
	RemittanceRef string         `json:"remittanceRef,omitempty"`
	// RemittanceNumber is the remittance's CL- number, the same for every order handed over together.
	RemittanceNumber string         `json:"remittanceNumber,omitempty"`
	ShortAmount      money.Piasters `json:"shortAmount,omitempty"`
	// AttentionReason is why the amount waits for the merchant (list answers only; never stored).
	AttentionReason string `json:"attentionReason,omitempty"`
}

// SplitRemittance shares what arrived and the fees of one handover across its lines, in
// proportion to each line's collected amount, so the shares always add up to the totals (audit
// A30: the whole batch used to land on every line). The combined amount is shared first and the
// fees inside each line's share: sharing arrived and fees separately, each with its remainder on
// the last line, could remit one line more than it collected (two lines of 1 piaster, 1 arrived
// and 1 in fees, put 2 on the last line) and leave the other short.
func SplitRemittance(amounts []money.Piasters, arrived, fees money.Piasters) (arrivedOf, feesOf []money.Piasters) {
	combined := allocate(amounts, amounts, arrived+fees)
	feesOf = allocate(combined, combined, fees)
	arrivedOf = make([]money.Piasters, len(amounts))
	for i := range amounts {
		arrivedOf[i] = combined[i] - feesOf[i]
	}
	return arrivedOf, feesOf
}

// allocate shares value across lines in proportion to weights by largest remainder, so the
// shares add up to value exactly and, when value fits under the caps, no line passes its cap.
func allocate(weights, caps []money.Piasters, value money.Piasters) []money.Piasters {
	out := make([]money.Piasters, len(weights))
	var total, capTotal money.Piasters
	for i, w := range weights {
		total += w
		capTotal += caps[i]
	}
	if value <= 0 || total <= 0 || len(weights) == 0 {
		if value > 0 && len(weights) > 0 {
			out[len(weights)-1] = value
		}
		return out
	}
	type remainder struct {
		i int
		r *big.Int
	}
	rems := make([]remainder, len(weights))
	var given money.Piasters
	for i, w := range weights {
		// big.Int: value*w overflows int64 for very large batches and would share wrapped,
		// possibly negative, amounts across the lines.
		num := new(big.Int).Mul(big.NewInt(int64(value)), big.NewInt(int64(w)))
		q, r := new(big.Int).QuoRem(num, big.NewInt(int64(total)), new(big.Int))
		out[i] = money.Piasters(q.Int64())
		if value <= capTotal && out[i] > caps[i] {
			out[i] = caps[i]
		}
		given += out[i]
		rems[i] = remainder{i, r}
	}
	sort.Slice(rems, func(a, b int) bool {
		if c := rems[a].r.Cmp(rems[b].r); c != 0 {
			return c > 0
		}
		return rems[a].i < rems[b].i
	})
	// The leftover is below the line count unless caps held shares back; either way it goes one
	// piaster at a time to the largest remainders that still have room.
	for left := value - given; left > 0; {
		progressed := false
		for _, rem := range rems {
			if left == 0 {
				break
			}
			if value <= capTotal && out[rem.i] >= caps[rem.i] {
				continue
			}
			out[rem.i]++
			left--
			progressed = true
		}
		if !progressed {
			break
		}
	}
	return out
}

func RecordRemittance(c *CollectionItem, arrived, fees money.Piasters, ref, date string) {
	c.Fees = fees
	c.RemittedAt = date
	c.RemittanceRef = ref
	if arrived+fees < c.Amount {
		c.Status = "short"
		c.ShortAmount = c.Amount - arrived - fees
		return
	}
	c.Status = "remitted"
	c.ShortAmount = 0
}
