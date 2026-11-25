package collections

type CollectionItem struct {
	ID            string  `json:"id"`
	OrderID       string  `json:"orderId,omitempty"`
	OrderNumber   string  `json:"orderNumber"`
	CustomerName  string  `json:"customerName"`
	Holder        string  `json:"holder"`
	HolderType    string  `json:"holderType"` // company | courier
	Amount        float64 `json:"amount"`
	Fees          float64 `json:"fees"`
	Status        string  `json:"status"` // out_for_delivery | held | remitted | short
	CollectedAt   string  `json:"collectedAt,omitempty"`
	RemittedAt    string  `json:"remittedAt,omitempty"`
	RemittanceRef string  `json:"remittanceRef,omitempty"`
	ShortAmount   float64 `json:"shortAmount,omitempty"`
}

func NetAmount(c CollectionItem) float64 {
	return c.Amount - c.Fees
}

func RecordRemittance(c *CollectionItem, arrived, fees float64, ref, date string) {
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
