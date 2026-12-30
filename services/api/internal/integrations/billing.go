package integrations

import (
	"errors"
	"time"

	"coco/services/api/internal/platform/money"
)

// How a store pays a shipping company (owner, 2026-11-28). The dashboard mirrors these rules in
// lib/carrier-billing.ts and chargeCarrierAccount (order-flow/engine.ts).
//
//   - deduct: the company keeps the shipping price and its fees from the cash it collected and
//     remits the rest (daily, weekly or every N days). Nothing is charged to an account.
//   - per_shipment: the store pays each shipment by wallet, InstaPay, cash to the courier or cash at
//     the company's branch. Paid at pickup: recorded as paid. Paid later: added to what is owed.
//   - prepaid: a balance the store tops up; each shipment is taken from it.
//   - deposit: a fixed amount held by the company; each shipment is taken from it and the store
//     brings it back up to the agreed amount.
//   - invoice: shipments are added up and paid at the end of the month.
const (
	ModeDeduct      = "deduct"
	ModePerShipment = "per_shipment"
	ModePrepaid     = "prepaid"
	ModeDeposit     = "deposit"
	ModeInvoice     = "invoice"
)

// Account movements (carrier_account_entries).
const (
	EntryCharge = "charge"  // a shipment taken from the balance or added to what is owed
	EntryPaid   = "paid"    // a shipment paid on the spot (per_shipment at pickup)
	EntryTopUp  = "topup"   // money added to a prepaid balance or a deposit
	EntryPay    = "payment" // money paid against what is owed
	EntryAdjust = "adjust"  // a correction of the balance or what is owed, with a reason
)

// AccountEntry is one movement on a shipping company's account.
type AccountEntry struct {
	ID        int64          `json:"id"`
	Kind      string         `json:"kind"`
	Amount    money.Piasters `json:"amount"` // signed for adjust, positive otherwise
	After     money.Piasters `json:"after"`  // the balance or the amount owed after the movement
	Channel   string         `json:"channel,omitempty"`
	Reference string         `json:"reference,omitempty"`
	Note      string         `json:"note,omitempty"`
	By        string         `json:"by,omitempty"`
	CreatedAt time.Time      `json:"createdAt"`
}

// AccountAction is what the merchant records from the dashboard.
type AccountAction struct {
	Kind      string         `json:"kind"`   // topup | payment | adjust
	Amount    money.Piasters `json:"amount"` // adjust: the new balance or amount owed
	Channel   string         `json:"channel"`
	Reference string         `json:"reference"`
	Note      string         `json:"note"`
}

var (
	payMethods  = map[string]bool{"wallet": true, "instapay": true, "cash_courier": true, "cash_branch": true}
	settlements = map[string]bool{"daily": true, "weekly": true, "every_days": true}
)

// usesBalance: the account holds the store's money (prepaid, deposit).
func usesBalance(mode string) bool { return mode == ModePrepaid || mode == ModeDeposit }

// usesOwed: the account holds what the store owes (invoice, per_shipment paid later).
func usesOwed(b ShippingBilling) bool {
	return b.Mode == ModeInvoice || (b.Mode == ModePerShipment && b.PayTiming != "at_pickup")
}

// Validate checks a billing setting and returns one message per field.
func (b ShippingBilling) Validate() map[string]string {
	errs := map[string]string{}
	switch b.Mode {
	case ModeDeduct:
		if b.Settlement != "" && !settlements[b.Settlement] {
			errs["settlement"] = "اختر موعد التوريد."
		}
		if b.Settlement == "every_days" && (b.SettleDays < 1 || b.SettleDays > 60) {
			errs["settleDays"] = "عدد الأيام يكون من 1 إلى 60."
		}
	case ModePerShipment:
		if !payMethods[b.PayMethod] {
			errs["payMethod"] = "اختر طريقة الدفع للشركة."
		}
		if b.PayTiming != "at_pickup" && b.PayTiming != "later" {
			errs["payTiming"] = "اختر موعد الدفع."
		}
	case ModeDeposit:
		if b.DepositAmount <= 0 {
			errs["depositAmount"] = "اكتب مبلغ التأمين المتفق عليه مع الشركة."
		}
	case ModePrepaid, ModeInvoice:
	default:
		errs["mode"] = "اختر طريقة الدفع للشركة."
	}
	if b.LowBalanceAt < 0 || b.DepositAmount < 0 {
		errs["lowBalanceAt"] = "المبلغ لا يكون أقل من صفر."
	}
	return errs
}

// keepAccount carries the server-kept amounts of the stored setting into a saved one, so a
// settings save never resets a balance or what is owed.
func keepAccount(saved *ShippingBilling, stored *ShippingBilling) {
	if saved == nil {
		return
	}
	// Read first: the card switch saves the stored setting itself, so both may be one struct.
	var balance, owed money.Piasters
	if stored != nil {
		balance, owed = stored.Balance, stored.Owed
	}
	saved.Balance, saved.Owed = balance, owed
}

// chargeText is the activity log line for a shipment charged to the account.
func chargeText(b ShippingBilling, name string, cost money.Piasters) (string, string) {
	switch {
	case usesBalance(b.Mode):
		return EntryCharge, ". خُصم " + cost.Format() + " من رصيد " + name + "، والمتبقي " + b.Balance.Format()
	case b.Mode == ModePerShipment && b.PayTiming == "at_pickup":
		return EntryPaid, ". دُفع " + cost.Format() + " إلى " + name + " عند استلام الشحنة"
	case usesOwed(b):
		return EntryCharge, ". أُضيف " + cost.Format() + " إلى المبلغ المستحق إلى " + name + "، والإجمالي " + b.Owed.Format()
	}
	return "", ""
}

// accountOpen reports a company account that still holds the store's money or a debt.
func accountOpen(b *ShippingBilling) bool { return b != nil && (b.Balance != 0 || b.Owed != 0) }

// ErrAccountOpen refuses changing how the store pays a company, or deleting the company, while its
// account still holds money or a debt: the amount would leave the screens (2026-12-01 review).
var ErrAccountOpen = errors.New("account still open")

// modeChangeAllowed is false when the payment mode changes while the account is still open.
func modeChangeAllowed(stored, saved *ShippingBilling) bool {
	return !accountOpen(stored) || saved == nil || saved.Mode == stored.Mode
}
