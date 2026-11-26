package collections

import "koko/services/api/internal/platform/money"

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
}

func NetAmount(c CollectionItem) money.Piasters {
	return c.Amount - c.Fees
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
