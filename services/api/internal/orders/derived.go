package orders

import "coco/services/api/internal/platform/money"

// derivedRow holds the fields stored next to each order so lists and tabs can filter in SQL.
// They are recomputed and written in the same transaction as every change to the order.
type derivedRow struct {
	StatusView        string
	PaymentStatus     string
	PaidAmount        money.Piasters
	NeedsActionReason string
	WaitsForTransfer  bool
}

// withAction is WithDerived plus the merchant's part, worked out once: an order with a problem
// shows «يحتاج إجراء» in place of its status (owner 2026-12-17), whatever the problem.
func withAction(o FullOrder, ctx RuleContext) (FullOrder, *ActionNeed) {
	o = WithDerived(o)
	need := ActionNeedOf(o, ctx)
	if need != nil {
		o.StatusView = "action_needed"
		o.DeliveryStatusLabel = StatusViewLabels["action_needed"]
	}
	return o, need
}

// problemOf is the stored reason line: the problem, or "".
func problemOf(n *ActionNeed) string {
	if n == nil {
		return ""
	}
	return n.Problem
}

// derive fills the order's derived fields and returns what is stored for it.
func derive(o FullOrder, ctx RuleContext) (FullOrder, derivedRow) {
	o, need := withAction(o, ctx)
	return o, derivedRow{
		StatusView:        o.StatusView,
		PaymentStatus:     o.PaymentStatus,
		PaidAmount:        o.PaidAmount,
		NeedsActionReason: problemOf(need),
		WaitsForTransfer:  WaitsForTransfer(o),
	}
}

// OrderView is an order as the API returns it: the order with its derived fields, plus what the
// dashboard shows next to it (why it needs action, refund due, money summary, allowed steps).
type OrderView struct {
	FullOrder
	NeedsActionReason string             `json:"needsActionReason,omitempty"`
	ActionNeed        *ActionNeed        `json:"actionNeed,omitempty"`
	RefundDue         money.Piasters     `json:"refundDue"`
	MoneySummary      MoneySummaryResult `json:"moneySummary"`
	Actions           []AvailableAction  `json:"actions"`
	// Flags are the duplicate and blocked-customer warnings; set on the list and on one order.
	Flags *Flags `json:"flags,omitempty"`
}

func viewOf(o FullOrder, ctx RuleContext) OrderView {
	o, need := withAction(o, ctx)
	actions := AvailableActions(o, ctx)
	if actions == nil {
		actions = []AvailableAction{}
	}
	return OrderView{
		FullOrder:         o,
		NeedsActionReason: problemOf(need),
		ActionNeed:        need,
		RefundDue:         RefundDue(o, ctx),
		MoneySummary:      MoneySummary(o),
		Actions:           actions,
	}
}
