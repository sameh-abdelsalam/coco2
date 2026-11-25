package damaged

type DamagedItem struct {
	ID          string  `json:"id"`
	ProductName string  `json:"productName"`
	Variant     string  `json:"variant,omitempty"`
	Quantity    int     `json:"quantity"`
	UnitCost    float64 `json:"unitCost"`
	Source      string  `json:"source"` // return | warehouse | shipping
	OrderNumber string  `json:"orderNumber,omitempty"`
	ReturnID    string  `json:"returnId,omitempty"`
	Reason      string  `json:"reason,omitempty"`
	Date        string  `json:"date"`
	Status      string  `json:"status"` // pending | written_off | repaired | to_supplier | claimed
}

func DamageLoss(d DamagedItem) float64 {
	if d.Status == "repaired" || d.Status == "claimed" {
		return 0
	}
	return float64(d.Quantity) * d.UnitCost
}
