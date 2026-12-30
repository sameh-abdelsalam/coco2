package orders

import (
	"context"
	"fmt"
	"slices"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
)

// The engine is the only code that moves an order between statuses or records money for it,
// ported from the dashboard's engine.ts. Each step checks the rules again, changes the order,
// writes the activity log and keeps the ledger, stock, collections and customer record in step,
// all in one transaction.

// Actor is who did a step, and which manager approved it with an authenticator code (a team
// member's protected step; empty when the owner or the system did it).
type Actor struct {
	Name       string
	ApprovedBy string
	Reason     string
	// Member is true when a signed-in team member did the step: only steps done without one
	// (customer, carrier, transfer, system) become bell notifications (notices.go).
	Member bool
}

// ActionInput carries what a step needs (only the fields of that step are read).
type ActionInput struct {
	// confirm
	AllowShortage bool   `json:"allowShortage"`
	Channel       string `json:"channel"` // confirm: manual | phone | whatsapp | trusted; refund: how it was paid back
	// ship
	Carrier        string `json:"carrier"`
	CarrierLabel   string `json:"carrierLabel"`
	TrackingNumber string `json:"trackingNumber"`
	// deliver
	Collected   *float64 `json:"collected"` // pounds; nil means the full amount due
	ShortReason string   `json:"shortReason"`
	// cancel, reopen
	Reason string `json:"reason"`
	By     string `json:"by"` // cancel: manual | auto
	// lost
	Note          string   `json:"note"`
	Kind          string   `json:"kind"`   // lost | damaged
	Bearer        string   `json:"bearer"` // carrier | store | split
	CarrierAmount *float64 `json:"carrierAmount"`
	ShippingCost  float64  `json:"shippingCost"`
	Resolution    string   `json:"resolution"` // resend | refund
	// confirm_transfer, compensation, refund
	Amount    float64 `json:"amount"`
	Reference string  `json:"reference"`
	To        string  `json:"to"`
	Fee       float64 `json:"fee"`
	// request_prepay: the money already arrived (Reference is its transaction number), and the
	// number it came from.
	Arrived     bool   `json:"arrived"`
	SenderPhone string `json:"senderPhone"`
	// mark_fake: block the customer too
	Block bool `json:"block"`
}

// StepError is a refusal with the message the merchant sees (422).
type StepError struct{ Message string }

func (e *StepError) Error() string { return e.Message }

func refuse(format string, a ...any) error { return &StepError{Message: fmt.Sprintf(format, a...)} }

// step is one order step being run: the locked order, its state before, and what to save.
type step struct {
	ctx      context.Context
	tx       pgx.Tx
	tid      uuid.UUID
	now      time.Time
	loc      *time.Location // the store's day boundaries (Cairo)
	actor    Actor
	rules    RuleContext
	settings flowSettings
	billing  CarrierBilling
	order    FullOrder
	before   FullOrder
	ledger   []MoneyEntry // new money lines
	events   []OrderEvent // new activity lines
	created  bool         // the order is new: the live event is order.created
}

// today is the store's day for the records a step dates (the collected cash, damaged pieces):
// Cairo, like every day the dashboard shows, never the server's UTC day.
func (s *step) today() string { return s.now.In(s.loc).Format("2006-01-02") }

// addMoney appends a money line to the order and to what is saved.
func (s *step) addMoney(e MoneyEntry) {
	e.At = s.now.UTC().Format(time.RFC3339Nano)
	s.order.Ledger = append(s.order.Ledger, e)
	s.ledger = append(s.ledger, e)
}

// log writes the step's line the way commit() does in engine.ts: the reason, the actor's name,
// then an approval line when a manager's authenticator code let a member do the step.
func (s *step) log(kind, text string) {
	if s.actor.Reason != "" {
		text += " - السبب: " + s.actor.Reason
	}
	s.events = append(s.events, OrderEvent{Kind: kind, Text: fmt.Sprintf("%s (%s)", text, s.actor.Name)})
	if s.actor.ApprovedBy != "" {
		s.events = append(s.events, OrderEvent{Kind: "approval", Text: fmt.Sprintf("وافق %s على الإجراء بكود تطبيق المصادقة", s.actor.ApprovedBy)})
	}
}

// note writes a line without an actor (system messages such as confirmation states).
func (s *step) note(kind, text string) {
	s.events = append(s.events, OrderEvent{Kind: kind, Text: text})
}

// steps maps each action to its function. Refuse, return and exchange are registered as return
// cases (internal/returns), not as plain steps.
var steps = map[string]func(*step, ActionInput) error{
	"confirm":           stepConfirm,
	"send_confirmation": stepSendConfirmation,
	"process":           stepProcess,
	"ship":              stepShip,
	"deliver":           stepDeliver,
	"cancel":            stepCancel,
	"lost":              stepLost,
	"reopen":            stepReopen,
	"confirm_transfer":  stepConfirmTransfer,
	"remind_transfer":   stepRemindTransfer,
	"switch_cod":        stepSwitchCod,
	"request_prepay":    stepRequestPrepay,
	"refund":            stepRefund,
	"compensation":      stepCompensation,
	"release":           stepRelease,
	"mark_fake":         stepMarkFake,
	"drop_duplicate":    stepDropDuplicate,
}

// ErrReturnWindow answers steps that are registered in the return window, not as a plain step.
const ErrReturnWindow = "يُسجَّل الرفض والمرتجع والاستبدال من نافذة المرتجع."

// RunAction runs one step on an order and saves everything it changed. The caller has already
// passed the manager approval gate when the step needs it (handler.stepActor).
func (s *Store) RunAction(ctx context.Context, tid uuid.UUID, id, action string, in ActionInput, actor Actor) (OrderView, error) {
	if side, ok := sideSteps[action]; ok {
		return s.runSide(ctx, tid, id, side.allowed, side.run, in, actor)
	}
	run, ok := steps[action]
	if !ok {
		if action == "refuse" || action == "return" || action == "exchange" {
			return OrderView{}, &StepError{Message: ErrReturnWindow}
		}
		return OrderView{}, &StepError{Message: ErrActionNotAvailable}
	}
	var v OrderView
	err := db.WithTenantTxAgain(ctx, s.pool, tid, func(tx pgx.Tx) error {
		st, err := s.beginStep(ctx, tx, tid, id, actor)
		if err != nil {
			return err
		}
		if why := CheckAction(WithDerived(st.order), action, st.rules); why != "" {
			return &StepError{Message: why}
		}
		if err := run(st, in); err != nil {
			return err
		}
		if v, err = s.finishStep(st); err != nil {
			return err
		}
		return nil
	})
	return v, err
}

func (s *Store) beginStep(ctx context.Context, tx pgx.Tx, tid uuid.UUID, id string, actor Actor) (*step, error) {
	fs, err := loadFlowSettings(ctx, tx, tid)
	if err != nil {
		return nil, err
	}
	return s.beginStepWith(ctx, tx, tid, id, actor, fs)
}

// beginStepWith is beginStep with the flow settings already read (a new order reads them before
// it takes its number, so the number's lock is held for less).
func (s *Store) beginStepWith(ctx context.Context, tx pgx.Tx, tid uuid.UUID, id string, actor Actor, fs flowSettings) (*step, error) {
	o, err := loadOrder(ctx, tx, tid, id, true)
	if err != nil {
		return nil, err
	}
	rc, err := s.ruleContextWith(ctx, tx, tid, fs, []string{id})
	if err != nil {
		return nil, err
	}
	before, _ := withAction(o, rc)
	return &step{ctx: ctx, tx: tx, tid: tid, now: s.now(), loc: s.loc, actor: actor, rules: rc, settings: fs,
		billing: s.billing, order: o, before: before}, nil
}

// finishStep saves the order, its new money and activity lines, and adds the payment-status line
// when the money moved it (as changeOrder does), then returns the saved order.
func (s *Store) finishStep(st *step) (OrderView, error) {
	// A step may change what the rules read (a refund closes return cases), so read it again.
	rc, err := s.ruleContextWith(st.ctx, st.tx, st.tid, st.settings, []string{st.order.ID})
	if err != nil {
		return OrderView{}, err
	}
	st.rules = rc
	// The pieces of an order that ended are with the customer, lost, or come back through their
	// return case: it holds none, so deleting it, or cancelling it once reopened, gives none back.
	if !stillOpen(st.order.DeliveryStatus) {
		st.order.StockHeld = false
	}
	o, d := derive(st.order, st.rules)
	if o.PaymentStatusLabel != st.before.PaymentStatusLabel {
		st.note("payment", fmt.Sprintf("تغيّرت حالة الدفع إلى «%s»", o.PaymentStatusLabel))
	}
	if err := updateOrder(st.ctx, st.tx, st.tid, o, d); err != nil {
		return OrderView{}, err
	}
	// Also after the end: money kept at first and refunded later leaves the amount owed again.
	if endedUncollected(o.DeliveryStatus) && !keepsCarried(o, st.rules) {
		if err := freeCarriedCases(st.ctx, st.tx, st.tid, o); err != nil {
			return OrderView{}, err
		}
	}
	if err := appendLedger(st.ctx, st.tx, st.tid, o.ID, st.ledger, st.now); err != nil {
		return OrderView{}, err
	}
	if err := appendHistory(st.ctx, st.tx, st.tid, o.ID, st.events, st.now); err != nil {
		return OrderView{}, err
	}
	event, text := "order.updated", ""
	if st.created {
		event = "order.created"
	}
	if n := len(st.events); n > 0 {
		text = st.events[n-1].Text
	}
	if err := announce(st.ctx, st.tx, st.tid, event, o, d, text); err != nil {
		return OrderView{}, err
	}
	why := d.NeedsActionReason
	for _, e := range st.events {
		if e.Kind == "delivery" && o.StatusView != "action_needed" {
			why = e.Text
		}
	}
	if !reminderComing(o, st.rules) {
		if err := orderNotices(st.ctx, st.tx, st.tid, st.actor, st.created, st.before, o, why); err != nil {
			return OrderView{}, err
		}
	}
	if err := queueWebhooks(st.ctx, st.tx, st.tid, st.before, o, d, st.created); err != nil {
		return OrderView{}, err
	}
	saved, err := loadOrder(st.ctx, st.tx, st.tid, o.ID, false)
	if err != nil {
		return OrderView{}, err
	}
	return viewOf(saved, st.rules), nil
}

// stillOpen is an order on its way to the customer: it holds its pieces and its code's use, and
// counts in the customer's open orders.
func stillOpen(deliveryStatus string) bool {
	return slices.Contains([]string{"new", "confirmed", "processing", "shipped"}, deliveryStatus)
}

// runSide runs a side step (engine_carrier.go) with its own check instead of the status rules.
func (s *Store) runSide(ctx context.Context, tid uuid.UUID, id string, allowed func(FullOrder) string, run func(*step, ActionInput) error, in ActionInput, actor Actor) (OrderView, error) {
	var v OrderView
	err := db.WithTenantTxAgain(ctx, s.pool, tid, func(tx pgx.Tx) error {
		st, err := s.beginStep(ctx, tx, tid, id, actor)
		if err != nil {
			return err
		}
		if why := allowed(st.order); why != "" {
			return &StepError{Message: why}
		}
		if err := run(st, in); err != nil {
			return err
		}
		v, err = s.finishStep(st)
		return err
	})
	return v, err
}
