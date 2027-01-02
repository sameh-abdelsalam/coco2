package orders

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/platform/money"
)

// What a store customer may pay ahead (owner, 2027-01-02): the whole order, the shipping price only,
// or a deposit. The names the cart sends as its plan are PlanFull, PlanShipping and PlanDeposit.
const (
	PlanFull     = "wallet"
	PlanShipping = "shipping"
	PlanDeposit  = "deposit"
)

// PrepayOption is one way to pay ahead: whether the customer sees it, and what it gives them.
type PrepayOption struct {
	On bool `json:"on"`
	// One discount on the products: a percent, or a fixed amount.
	DiscountPercent float64        `json:"discountPercent,omitempty"`
	DiscountAmount  money.Piasters `json:"discountAmount,omitempty"`
	// FreeShipping is never on the shipping option: shipping is what it asks for.
	FreeShipping bool `json:"freeShipping,omitempty"`
}

// Discount is what the option takes off the products.
func (o PrepayOption) Discount(products money.Piasters) money.Piasters {
	d := o.DiscountAmount
	if o.DiscountPercent > 0 {
		d = money.Piasters(math.Round(float64(products) * min(o.DiscountPercent, 100) / 100))
	}
	return min(max(d, 0), max(products, 0))
}

// PrepaySettings are the transfer rules, kept on CoCo Pay as settings.prepay. The merchant turns each
// option on and gives it its own reward; a merchant creating an order in the dashboard may still choose.
type PrepaySettings struct {
	Full     PrepayOption `json:"full"`
	Shipping PrepayOption `json:"shipping"`
	Deposit  PrepayOption `json:"deposit"`
	// DepositRule: fixed (DepositValue) | percent (DepositPercent of the total).
	DepositRule    string         `json:"depositRule"`
	DepositValue   money.Piasters `json:"depositValue,omitempty"`
	DepositPercent float64        `json:"depositPercent,omitempty"`
	// DefaultChoice is the plan picked first for the customer.
	DefaultChoice string `json:"defaultChoice,omitempty"`
	// PartMinOrder: shipping only and the deposit are offered from this price of the products (0: always).
	PartMinOrder money.Piasters `json:"partMinOrder,omitempty"`
	// TimeoutMinutes is how long the transfer may take before the order shows a failed transfer.
	TimeoutMinutes int `json:"timeoutMinutes"`
	// ReminderAuto sends one WhatsApp reminder ReminderMinutes after the transfer started.
	ReminderAuto    bool `json:"reminderAuto"`
	ReminderMinutes int  `json:"reminderMinutes"`
}

// MaxTransferMinutes is the platform's cap on a transfer's waiting time (owner, 2026-12-04): a
// merchant chooses up to one hour, so no order waits, holds stock or is followed longer.
const MaxTransferMinutes = 60

// DefaultPrepay is what a transfer method starts with.
func DefaultPrepay() PrepaySettings {
	return PrepaySettings{Full: PrepayOption{On: true}, Shipping: PrepayOption{On: true}, DepositRule: "percent", DefaultChoice: PlanFull, TimeoutMinutes: 30, ReminderAuto: true, ReminderMinutes: 5}
}

// PrepayOf is a method's saved rules, or the defaults when it has none.
func PrepayOf(p *PrepaySettings) PrepaySettings {
	if p == nil {
		return DefaultPrepay()
	}
	out := *p
	d := DefaultPrepay()
	if !out.Full.On && !out.Shipping.On && !out.Deposit.On {
		out.Full.On = true // paying by transfer always has one way at least
	}
	if out.DepositRule == "" {
		out.DepositRule = d.DepositRule
	}
	if out.DefaultChoice == "" {
		out.DefaultChoice = d.DefaultChoice
	}
	if out.TimeoutMinutes <= 0 {
		out.TimeoutMinutes = d.TimeoutMinutes
	}
	// Settings saved before the one-hour cap (owner, 2026-12-04) are read capped, never longer.
	if out.TimeoutMinutes > MaxTransferMinutes {
		out.TimeoutMinutes = MaxTransferMinutes
	}
	if out.ReminderMinutes <= 0 {
		out.ReminderMinutes = d.ReminderMinutes
	}
	// The reminder may come after the waiting time (an hour or two), never unbounded: the sweep
	// casts it to a database int.
	out.ReminderMinutes = min(out.ReminderMinutes, 7*24*60)
	return out
}

// Option is the rules of a plan; an unknown plan is the full one.
func (p PrepaySettings) Option(plan string) PrepayOption {
	switch plan {
	case PlanShipping:
		return p.Shipping
	case PlanDeposit:
		return p.Deposit
	}
	return p.Full
}

// PayNow is what a plan asks ahead of an order's total, never more than the total.
func (p PrepaySettings) PayNow(plan string, total, shipping money.Piasters) money.Piasters {
	raw := total
	switch plan {
	case PlanShipping:
		raw = shipping
	case PlanDeposit:
		raw = p.DepositValue
		if p.DepositRule != "fixed" {
			raw = money.Piasters(math.Round(float64(total) * min(max(p.DepositPercent, 0), 100) / 100))
		}
	}
	return min(max(raw, 0), max(total, 0))
}

// DashboardPart is how a part paid ahead is counted for an order made in the dashboard: as the
// store's deposit when it takes one, else the shipping price.
func (p PrepaySettings) DashboardPart() string {
	if p.Deposit.On {
		return PlanDeposit
	}
	return PlanShipping
}

// Validate returns one message per field.
func (p PrepaySettings) Validate() map[string]string {
	errs := map[string]string{}
	if !p.Full.On && !p.Shipping.On && !p.Deposit.On {
		errs["options"] = "اترك اختيارًا واحدًا على الأقل ظاهرًا للعميل."
	}
	for plan, o := range map[string]PrepayOption{"full": p.Full, "shipping": p.Shipping, "deposit": p.Deposit} {
		switch {
		case !(o.DiscountPercent >= 0 && o.DiscountPercent <= 100):
			errs[plan+"Discount"] = "نسبة الخصم تكون من 0 إلى 100."
		case o.DiscountAmount < 0:
			errs[plan+"Discount"] = "مبلغ الخصم لا يكون أقل من صفر."
		case o.DiscountPercent > 0 && o.DiscountAmount > 0:
			errs[plan+"Discount"] = "اختر خصمًا واحدًا: نسبة أو مبلغًا ثابتًا."
		}
	}
	if p.Shipping.FreeShipping {
		errs["shippingFree"] = "لا يكون الشحن مجانيًا مع دفع مصاريف الشحن مقدمًا."
	}
	switch p.DepositRule {
	case "fixed":
		if p.DepositValue < 0 || (p.Deposit.On && p.DepositValue == 0) {
			errs["depositValue"] = "اكتب مبلغ العربون."
		}
	case "percent":
		if !(p.DepositPercent >= 0 && p.DepositPercent < 100) || (p.Deposit.On && p.DepositPercent == 0) {
			errs["depositValue"] = "نسبة العربون تكون أكبر من 0 وأقل من 100."
		}
	default:
		errs["depositRule"] = "اختر طريقة حساب العربون."
	}
	switch p.DefaultChoice {
	case "", PlanFull, PlanShipping, PlanDeposit:
	default:
		errs["defaultChoice"] = "اختر الاختيار الظاهر أولًا."
	}
	if p.PartMinOrder < 0 {
		errs["partMinOrder"] = "المبلغ لا يكون أقل من صفر."
	}
	if p.TimeoutMinutes < 1 || p.TimeoutMinutes > MaxTransferMinutes {
		errs["timeoutMinutes"] = "مهلة التحويل من دقيقة إلى 60 دقيقة."
	}
	// The reminder may come after the waiting time ends: it then starts a new one (owner, 2026-12-04).
	if p.ReminderAuto && (p.ReminderMinutes < 1 || p.ReminderMinutes > 7*24*60) {
		errs["reminderMinutes"] = "التذكير يكون بعد دقيقة على الأقل، وحتى أسبوع."
	}
	return errs
}

// LoadPrepay reads the rules of a payment method (its id is the transfer's channel).
func LoadPrepay(ctx context.Context, tx pgx.Tx, tid uuid.UUID, channel string) (PrepaySettings, error) {
	var raw []byte
	err := tx.QueryRow(ctx, `SELECT settings->'prepay' FROM integrations WHERE tenant_id = $1 AND id = $2 AND kind = 'payment'`, tid, channel).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return DefaultPrepay(), nil
	}
	// A failed read must surface: Scan leaves raw empty on error, so the empty checks below would
	// otherwise turn a database failure into the default rules (a wrong waiting time and deposit).
	if err != nil {
		return DefaultPrepay(), err
	}
	if len(raw) == 0 || string(raw) == "null" {
		return DefaultPrepay(), nil
	}
	var p PrepaySettings
	if err := json.Unmarshal(raw, &p); err != nil {
		return DefaultPrepay(), nil
	}
	return PrepayOf(&p), nil
}

// startTransfer opens the transfer an order waits for, with the method's waiting time and reminder
// kept on it, so a later change of the settings never moves an order that already waits.
func startTransfer(p PrepaySettings, now time.Time, channel string, amount money.Piasters) *TransferCheck {
	t := &TransferCheck{State: "awaiting", Amount: amount, Channel: channel, StartedAt: now.UTC().Format(time.RFC3339),
		Deadline: now.Add(time.Duration(p.TimeoutMinutes) * time.Minute).UTC().Format(time.RFC3339), TimeoutMinutes: p.TimeoutMinutes}
	if p.ReminderAuto {
		t.RemindAfter = p.ReminderMinutes
	}
	return t
}
