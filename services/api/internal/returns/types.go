// Package returns holds refusals, returns and exchanges (return cases), the same rules as the
// dashboard's returns-store.ts, return-registration.ts and the return window's logic.
package returns

import (
	"encoding/json"
	"fmt"
	"strings"

	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/money"
)

// ReturnItem is a piece sent back in a case.
type ReturnItem struct {
	Name      string         `json:"name"`
	Variant   string         `json:"variant,omitempty"`
	Quantity  int            `json:"quantity"`
	UnitPrice money.Piasters `json:"unitPrice"`
	Condition string         `json:"condition"` // good | damaged | customer_damaged
}

// ReturnCase is a refusal, a return or an exchange.
type ReturnCase struct {
	ID                  string         `json:"id"`
	Number              string         `json:"number"` // RT-1001 (internal/numbers)
	Type                string         `json:"type"`   // refusal | return | exchange
	OrderID             string         `json:"orderId,omitempty"`
	OrderNumber         string         `json:"orderNumber"`
	CustomerName        string         `json:"customerName"`
	CustomerPhone       string         `json:"customerPhone"`
	Governorate         string         `json:"governorate"`
	Items               []ReturnItem   `json:"items"`
	FaultBy             string         `json:"faultBy"` // customer | store
	Reason              string         `json:"reason,omitempty"`
	ShippingCost        money.Piasters `json:"shippingCost"`
	CustomerShare       money.Piasters `json:"customerShare"`
	PaidByCustomer      money.Piasters `json:"paidByCustomer"`
	Status              string         `json:"status"`      // awaiting | in_transit | received | closed
	MoneyStatus         string         `json:"moneyStatus"` // see MoneyStatusLabels
	Date                string         `json:"date"`
	Notes               string         `json:"notes,omitempty"`
	Surcharge           money.Piasters `json:"surcharge,omitempty"`
	ReturnTracking      string         `json:"returnTracking,omitempty"`
	CarriedToOrder      string         `json:"carriedToOrder,omitempty"`
	Received            bool           `json:"received,omitempty"`
	ExchangeOrderID     string         `json:"exchangeOrderId,omitempty"`
	ExchangeOrderNumber string         `json:"exchangeOrderNumber,omitempty"`
	// Charged is what the trip took from the account of ChargedCarrier (0: nothing), for the server only.
	ChargedCarrier string         `json:"-"`
	Charged        money.Piasters `json:"-"`
	// AttentionReason is why the case waits for the merchant (list answers only; never stored).
	AttentionReason string `json:"attentionReason,omitempty"`
	// Balance is CustomerBalance, written on every answer; a value sent in is ignored (MarshalJSON).
	Balance money.Piasters `json:"balance"`
}

// TypeLabels name the case types (RETURN_TYPES).
var TypeLabels = map[string]string{"refusal": "رفض الاستلام", "return": "مرتجع", "exchange": "استبدال"}

// StatusLabels say where the returned goods are (RETURN_STATUSES).
var StatusLabels = map[string]string{
	"awaiting":   "القطع ما زالت عند العميل",
	"in_transit": "القطع في الطريق إلى المخزن",
	"received":   "القطع وصلت وفُحصت",
	"closed":     "الحالة انتهت",
}

// MoneyStatusLabels say where the customer's money stands (MONEY_STATUSES).
var MoneyStatusLabels = map[string]string{
	"none":            "لا توجد مبالغ مستحقة",
	"refund_pending":  "مبلغ مستحق للعميل",
	"refunded":        "تم رد المبلغ للعميل",
	"collect_pending": "مبلغ مستحق على العميل",
	"collected":       "تم التحصيل من العميل",
	"carried_forward": "تُضاف على طلبه القادم",
	"waived":          "تم التنازل عن المبلغ",
}

// ConditionLabels name a returned piece's condition (CONDITION_LABELS).
var ConditionLabels = map[string]string{"good": "سليمة", "damaged": "تالفة من الشحن", "customer_damaged": "أتلفها العميل"}

// IsDamaged: damaged pieces go to the damaged goods page, whoever damaged them.
func IsDamaged(condition string) bool { return condition != "good" }

// ItemsValue is the price of the returned pieces.
func ItemsValue(items []ReturnItem) money.Piasters {
	var s money.Piasters
	for _, i := range items {
		s += i.UnitPrice * money.Piasters(i.Quantity)
	}
	return s
}

// CustomerBalance is positive when the store owes the customer, negative when the customer owes.
func (c ReturnCase) CustomerBalance() money.Piasters {
	return c.PaidByCustomer - c.CustomerShare - c.Surcharge
}

// MarshalJSON writes the balance, so screens show the server's figure and never work it out.
func (c ReturnCase) MarshalJSON() ([]byte, error) {
	type plain ReturnCase
	c.Balance = c.CustomerBalance()
	return json.Marshal(plain(c))
}

// DefaultMoneyStatus matches the balance; used when a case is registered or received.
func DefaultMoneyStatus(balance money.Piasters) string {
	switch {
	case balance > 0:
		return "refund_pending"
	case balance < 0:
		return "collect_pending"
	}
	return "none"
}

// PiecesText lists pieces for the activity log ("1 قميص، 2 عطر"), same as piecesText.
func PiecesText(items []ReturnItem) string {
	parts := make([]string, len(items))
	for i, it := range items {
		parts[i] = fmt.Sprintf("%d %s", it.Quantity, it.Name)
	}
	return strings.Join(parts, "، ")
}

// CaseTypeBlocked says why a case type cannot be registered for an order in its status, same as
// caseTypeBlocked in return-wizard-logic.ts.
func CaseTypeBlocked(deliveryStatus, statusLabel, caseType string) string {
	shippedNotDelivered := deliveryStatus == "shipped"
	delivered := deliveryStatus == "delivered" || deliveryStatus == "partial_return"
	if caseType == "refusal" && !shippedNotDelivered {
		if delivered {
			return "الطلب وصل للعميل، فسجّله مرتجعًا لا رفضًا."
		}
		return fmt.Sprintf("رفض الاستلام يكون بعد خروج الشحنة. الطلب الآن «%s»، ويمكنك إلغاؤه من صفحة الطلب.", statusLabel)
	}
	if caseType != "refusal" && !delivered {
		return fmt.Sprintf("المرتجع والاستبدال يكونان بعد توصيل الطلب. الطلب الآن «%s».", statusLabel)
	}
	return ""
}

// FieldErrors maps a field of the return window to its message.
type FieldErrors map[string]string

// validate checks a case with the return window's messages.
func (c ReturnCase) validate(isNew bool, replacements int) FieldErrors {
	e := FieldErrors{}
	if TypeLabels[c.Type] == "" {
		e["type"] = "اختر نوع الحالة."
	}
	if isNew && c.OrderID == "" && c.OrderNumber == "" {
		e["order"] = "اختر الطلب أولًا."
	}
	if len(c.Items) == 0 {
		e["items"] = "اختر قطعة واحدة على الأقل."
	}
	for _, it := range c.Items {
		if it.Quantity < 1 || ConditionLabels[it.Condition] == "" {
			e["items"] = "راجع القطع: الكمية واحد على الأقل وحالة كل قطعة."
		}
	}
	if isNew && c.Type == "exchange" && c.OrderID != "" && replacements == 0 {
		e["items"] = "اختر القطعة البديلة لكل قطعة."
	}
	// A new case's share is computed on the server (money.go), which checks a typed share there.
	// A refusal that keeps the deposit holds the whole paid amount as the share, above the
	// shipping cost by design; that case must stay editable.
	keepDeposit := c.Type == "refusal" && c.CustomerShare == c.PaidByCustomer && c.PaidByCustomer > 0
	if !isNew && (c.ShippingCost < 0 || c.CustomerShare < 0 || (c.CustomerShare > c.ShippingCost && !keepDeposit)) {
		e["share"] = "ما يدفعه العميل من الشحن لا يزيد على تكلفة الشحن."
	}
	if StatusLabels[c.Status] == "" {
		e["status"] = "اختر مكان القطع الآن."
	}
	if c.FaultBy != "customer" && c.FaultBy != "store" {
		e["faultBy"] = "اختر على من الخطأ."
	}
	return e
}

// PricesFromOrder sets each returned piece's price to its price on the original order, so a
// return or an exchange credit is never worth what the window typed (audit A33). A piece the order
// does not have keeps its price (overReturned refuses pieces that were never ordered).
func PricesFromOrder(items []ReturnItem, order []orders.OrderItem) {
	for i := range items {
		for _, o := range order {
			if o.Name == items[i].Name && o.Variant == items[i].Variant {
				items[i].UnitPrice = o.UnitPrice
				break
			}
		}
	}
}

// settledMoney are the money statuses only the server's steps reach (refund with approval,
// collection, carrying to the next order, waiving): an edit never sets or clears them (audit A32).
var settledMoney = map[string]bool{"refunded": true, "collected": true, "carried_forward": true, "waived": true}
