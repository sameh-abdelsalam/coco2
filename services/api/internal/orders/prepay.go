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

// PrepaySettings are the rules of one transfer payment method (Vodafone Cash, InstaPay), kept on
// its payment app as settings.prepay (owner, 2026-12-02: every payment rule in Payment management,
// each method on its own). The merchant decides what the store's customer pays ahead; a merchant
// creating an order in the dashboard may still choose.
type PrepaySettings struct {
	// Mode: full (the whole amount ahead) | deposit (a deposit ahead, the rest on delivery) |
	// choice (the customer picks one of the two).
	Mode string `json:"mode"`
	// DepositRule: shipping (the shipping price) | fixed (DepositValue) | percent (DepositPercent of the total).
	DepositRule    string         `json:"depositRule"`
	DepositValue   money.Piasters `json:"depositValue,omitempty"`
	DepositPercent float64        `json:"depositPercent,omitempty"`
	// DefaultChoice is the option picked first for the customer in choice mode: full | deposit.
	DefaultChoice string `json:"defaultChoice,omitempty"`
	// DepositMinOrder: in choice mode the deposit is offered only from this order total (0: always).
	DepositMinOrder money.Piasters `json:"depositMinOrder,omitempty"`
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
	return PrepaySettings{Mode: "choice", DepositRule: "shipping", DefaultChoice: "full", TimeoutMinutes: 30, ReminderAuto: true, ReminderMinutes: 5}
}

// PrepayOf is a method's saved rules, or the defaults when it has none.
func PrepayOf(p *PrepaySettings) PrepaySettings {
	if p == nil {
		return DefaultPrepay()
	}
	out := *p
	d := DefaultPrepay()
	if out.Mode == "" {
		out.Mode = d.Mode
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

// Deposit is the deposit for an order total and its shipping price, never more than the total.
func (p PrepaySettings) Deposit(total, shipping money.Piasters) money.Piasters {
	if total <= 0 {
		return 0
	}
	var raw money.Piasters
	switch p.DepositRule {
	case "fixed":
		raw = p.DepositValue
	case "percent":
		percent := min(max(p.DepositPercent, 0), 100)
		raw = money.Piasters(math.Round(float64(total) * percent / 100))
	default:
		raw = shipping
	}
	return min(max(raw, 0), total)
}

// StorePlan is the plan a store customer gets: the merchant's mode decides, and in choice mode the
// customer's pick counts, with the deposit offered only from DepositMinOrder.
func (p PrepaySettings) StorePlan(asked string, total money.Piasters) string {
	switch p.Mode {
	case "full":
		return "wallet"
	case "deposit":
		return "deposit"
	}
	if asked == "deposit" && total >= p.DepositMinOrder {
		return "deposit"
	}
	return "wallet"
}

// Validate returns one message per field.
func (p PrepaySettings) Validate() map[string]string {
	errs := map[string]string{}
	switch p.Mode {
	case "full", "deposit", "choice":
	default:
		errs["prepayMode"] = "اختر ما يدفعه العميل مقدمًا."
	}
	if p.Mode != "full" {
		switch p.DepositRule {
		case "shipping":
		case "fixed":
			if p.DepositValue <= 0 {
				errs["depositValue"] = "اكتب مبلغ العربون."
			}
		case "percent":
			if p.DepositPercent <= 0 || p.DepositPercent >= 100 {
				errs["depositValue"] = "نسبة العربون تكون أكبر من 0 وأقل من 100."
			}
		default:
			errs["depositRule"] = "اختر طريقة حساب العربون."
		}
	}
	if p.DefaultChoice != "" && p.DefaultChoice != "full" && p.DefaultChoice != "deposit" {
		errs["defaultChoice"] = "اختر الاختيار الظاهر أولًا."
	}
	if p.DepositMinOrder < 0 {
		errs["depositMinOrder"] = "المبلغ لا يكون أقل من صفر."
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
