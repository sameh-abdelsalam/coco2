package returns

import "math"

type ReturnItem struct {
	Name      string  `json:"name"`
	Variant   string  `json:"variant,omitempty"`
	Quantity  int     `json:"quantity"`
	UnitPrice float64 `json:"unitPrice"`
	Condition string  `json:"condition"` // good | damaged | customer_damaged
}

type ReturnCase struct {
	ID                  string       `json:"id"`
	Type                string       `json:"type"` // refusal | return | exchange
	OrderID             string       `json:"orderId,omitempty"`
	OrderNumber         string       `json:"orderNumber"`
	CustomerName        string       `json:"customerName"`
	CustomerPhone       string       `json:"customerPhone"`
	Governorate         string       `json:"governorate"`
	Items               []ReturnItem `json:"items"`
	FaultBy             string       `json:"faultBy"` // customer | store
	Reason              string       `json:"reason,omitempty"`
	ShippingCost        float64      `json:"shippingCost"`
	CustomerShare       float64      `json:"customerShare"`
	PaidByCustomer      float64      `json:"paidByCustomer"`
	Status              string       `json:"status"`      // awaiting | in_transit | received | closed
	MoneyStatus         string       `json:"moneyStatus"` // none | refund_pending | refunded | collect_pending | collected | carried_forward | waived
	Date                string       `json:"date"`
	Notes               string       `json:"notes,omitempty"`
	Surcharge           float64      `json:"surcharge,omitempty"`
	ReturnTracking      string       `json:"returnTracking,omitempty"`
	CarriedToOrder      string       `json:"carriedToOrder,omitempty"`
	Received            bool         `json:"received,omitempty"`
	ExchangeOrderID     string       `json:"exchangeOrderId,omitempty"`
	ExchangeOrderNumber string       `json:"exchangeOrderNumber,omitempty"`
}

func CustomerBalance(c ReturnCase) float64 {
	return c.PaidByCustomer - c.CustomerShare - c.Surcharge
}

func DefaultMoneyStatus(balance float64) string {
	if balance > 0 {
		return "refund_pending"
	}
	if balance < 0 {
		return "collect_pending"
	}
	return "none"
}

func PayerShare(payer string, cost, fixed float64) float64 {
	switch payer {
	case "store":
		return 0
	case "customer":
		return cost
	case "half":
		return math.Round(cost / 2.0)
	case "fixed":
		return fixed
	default:
		return cost
	}
}
