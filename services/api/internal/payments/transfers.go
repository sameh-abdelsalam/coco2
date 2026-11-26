package payments

import (
	"fmt"
	"strings"
	"time"

	"koko/services/api/internal/orders"
	"koko/services/api/internal/platform/money"
)

type IncomingTransfer struct {
	ID         string         `json:"id"`
	Channel    string         `json:"channel"`
	Amount     money.Piasters `json:"amount"`
	Reference  string         `json:"reference"`
	From       string         `json:"from"`
	ReceivedAt string         `json:"receivedAt"`
	OrderID    string         `json:"orderId,omitempty"`
}

// SubmitTransferReference records the customer's transaction reference and moves state to checking.
func SubmitTransferReference(o *orders.FullOrder, reference string, now time.Time) bool {
	if o.Transfer == nil || o.Transfer.State == "matched" {
		return false
	}
	ref := strings.TrimSpace(reference)
	if ref == "" {
		return false
	}
	o.Transfer.State = "checking"
	o.Transfer.Reference = ref
	o.History = append(o.History, orders.OrderEvent{
		At:   now.UTC().Format(time.RFC3339),
		Kind: "money",
		Text: fmt.Sprintf("كتب العميل رقم العملية %s، وجارٍ التحقق", ref),
	})
	*o = orders.WithDerived(*o)
	return true
}

// AutoMatchTransfers matches orders in checking state with unused incoming transfers by exact reference and amount.
func AutoMatchTransfers(ords []*orders.FullOrder, incoming []*IncomingTransfer, now time.Time) []string {
	var matchedOrderIDs []string
	for _, o := range ords {
		if o.Transfer == nil || o.Transfer.State != "checking" || o.Transfer.Reference == "" {
			continue
		}
		missing := orders.MoneySummary(*o).PrepaidMissing
		var msg *IncomingTransfer
		for _, m := range incoming {
			if m.OrderID == "" && m.Reference == o.Transfer.Reference && m.Amount == missing {
				msg = m
				break
			}
		}
		if msg == nil {
			continue
		}
		msg.OrderID = o.ID
		o.Transfer.State = "matched"
		o.Ledger = append(o.Ledger, orders.NewMoneyEntry(orders.MoneyEntry{Kind: "transfer", Amount: msg.Amount, Channel: msg.Channel, Reference: msg.Reference, By: "auto"}, now))
		o.History = append(o.History, orders.OrderEvent{
			At:   now.UTC().Format(time.RFC3339),
			Kind: "money",
			Text: fmt.Sprintf("تأكد التحويل تلقائيًا: %s عبر %s، رقم العملية %s", msg.Amount.Format(), msg.Channel, msg.Reference),
		})
		*o = orders.WithDerived(*o)
		matchedOrderIDs = append(matchedOrderIDs, o.ID)
	}
	return matchedOrderIDs
}

// ExpireTransfers marks overdue awaiting/checking transfers as failed.
func ExpireTransfers(ords []*orders.FullOrder, now time.Time) []string {
	var expiredIDs []string
	for _, o := range ords {
		t := o.Transfer
		if t == nil || (t.State != "awaiting" && t.State != "checking") || t.Deadline == "" {
			continue
		}
		dl, err := time.Parse(time.RFC3339, t.Deadline)
		if err != nil || now.Before(dl) {
			continue
		}
		t.State = "failed"
		t.FailReason = "انتهت مهلة التحويل ولم يصل المبلغ"
		o.History = append(o.History, orders.OrderEvent{
			At:   now.UTC().Format(time.RFC3339),
			Kind: "payment",
			Text: "فشل الدفع: انتهت مهلة التحويل ولم يصل المبلغ",
		})
		*o = orders.WithDerived(*o)
		expiredIDs = append(expiredIDs, o.ID)
	}
	return expiredIDs
}
