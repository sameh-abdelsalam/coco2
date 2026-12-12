package collections

import (
	"math/big"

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
// proportion to each line's collected amount; the rounding remainder goes to the last line, so
// the shares always add up to the totals (audit A30: the whole batch used to land on every line).
func SplitRemittance(amounts []money.Piasters, arrived, fees money.Piasters) (arrivedOf, feesOf []money.Piasters) {
	arrivedOf = make([]money.Piasters, len(amounts))
	feesOf = make([]money.Piasters, len(amounts))
	var total money.Piasters
	for _, a := range amounts {
		total += a
	}
	var givenArrived, givenFees money.Piasters
	for i, a := range amounts {
		if i == len(amounts)-1 {
			arrivedOf[i], feesOf[i] = arrived-givenArrived, fees-givenFees
			break
		}
		if total > 0 {
			// big.Int: arrived*a overflows int64 for very large batches and would share
			// wrapped, possibly negative, amounts across the lines.
			share := func(v money.Piasters) money.Piasters {
				return money.Piasters(new(big.Int).Div(new(big.Int).Mul(big.NewInt(int64(v)), big.NewInt(int64(a))), big.NewInt(int64(total))).Int64())
			}
			arrivedOf[i], feesOf[i] = share(arrived), share(fees)
		}
		givenArrived += arrivedOf[i]
		givenFees += feesOf[i]
	}
	return arrivedOf, feesOf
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
