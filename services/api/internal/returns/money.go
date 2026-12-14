package returns

import (
	"context"
	"math"
	"math/bits"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/integrations"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/money"
)

// The money of a refusal, return or exchange is computed here, never taken from the return window
// (plan PLAN_server_calculations_2026-11-30, phase 2; owner, 2026-11-30): what the customer paid
// comes from the order's money ledger, the shipping cost and the customer's part from the shipping
// method's prices and policies unless the merchant typed them, and the money status from the
// balance. The window may lower what the customer paid (an agreement with the customer), never
// raise it; refunded, collected, carried and waived are reached only through the settle steps.

// MoneyChoices are what the merchant decides in the return window.
type MoneyChoices struct {
	// ShippingCost the merchant typed; nil: the shipping method's return or exchange price.
	ShippingCost *money.Piasters `json:"shippingCost"`
	// Payer of the shipping: store | customer | half | fixed; "": the shipping method's policy.
	Payer string `json:"payer"`
	// FixedShare is the customer's part when Payer is "fixed".
	FixedShare money.Piasters `json:"fixedShare"`
	// PaidOverride lowers what the customer paid for these pieces; nil: the order's ledger.
	PaidOverride *money.Piasters `json:"paidOverride"`
	// DepositChoice, for a refusal paid in advance: deduct (the customer's shipping part, the rest
	// back), keep (all of it), refund_all.
	DepositChoice string `json:"depositChoice"`
	// Surcharge on the customer for pieces they damaged (only counted with such a piece).
	Surcharge money.Piasters `json:"surcharge"`
}

// CaseMoney is a case's money as the server computes it.
type CaseMoney struct {
	ItemsValue     money.Piasters `json:"itemsValue"`
	SuggestedCost  money.Piasters `json:"suggestedCost"`
	SuggestedShare money.Piasters `json:"suggestedShare"`
	MethodName     string         `json:"methodName,omitempty"`
	ShippingCost   money.Piasters `json:"shippingCost"`
	// Payer is the shipping payer used (the policy's when the merchant chose none).
	Payer         string         `json:"payer"`
	PaidDefault   money.Piasters `json:"paidDefault"`
	Paid          money.Piasters `json:"paid"`
	CustomerShare money.Piasters `json:"customerShare"`
	Surcharge     money.Piasters `json:"surcharge"`
	Balance       money.Piasters `json:"balance"`
	MoneyStatus   string         `json:"moneyStatus"`
	// Difference of an exchange: positive, the customer pays more; negative, the store owes.
	Difference money.Piasters `json:"difference"`
	// ExchangeDue is what the replacement order collects at the door.
	ExchangeDue money.Piasters `json:"exchangeDue"`
}

// moneyInput is everything a case's money depends on.
type moneyInput struct {
	Type         string
	FaultBy      string
	Governorate  string
	Area         string
	Items        []ReturnItem // priced from the order
	Replacements []orders.ReplacementItem
	OrderNet     money.Piasters // what the customer paid on the order (transfers and collections less refunds)
	// Promised is what earlier open cases of the same order already owe the customer: two cases
	// each claiming against the whole amount paid would promise more than the order ever took,
	// and the refund (capped at what was paid) would silently close the rest.
	Promised money.Piasters
	HasOrder bool
	// Carrier is the shipping method that carried the order (its prices are the return trip's).
	Carrier string
	Apps    []integrations.Integration
	Choices MoneyChoices
}

// suggestShipping is the return or exchange price of the company that carried the order, the
// customer's part by its policy, and that policy (computeMoney follows it on the cost in effect).
// The trip back is charged to that company's account, so its own
// prices count (2026-12-02 review: before, the method serving the governorate today was used, even
// when another company carried the order). Without one (a store courier, a removed company) the
// method serving the governorate is used. A store fault on a return or an exchange follows the
// store-fault rule, the store by default.
func suggestShipping(in moneyInput) (cost, share money.Piasters, method string, policy *integrations.CostPolicy) {
	m := carrierApp(in.Apps, in.Carrier)
	if m == nil {
		m = integrations.ServingMethod(in.Apps, in.Governorate)
	}
	if m == nil {
		return 0, 0, "", nil
	}
	// The carrier's prices count even if it no longer serves the governorate: it carried this order.
	rates := m.Settings.Rates
	if g, found := rates[in.Governorate]; found && !g.Ships {
		g.Ships = true
		rates = map[string]integrations.GovernorateRate{in.Governorate: g}
	}
	if r, ok := integrations.RatesFor(rates, in.Governorate, in.Area); ok {
		p := r.ReturnPrice
		if in.Type == "exchange" {
			p = r.ExchangePrice
		}
		if p != nil {
			cost = *p
		}
	}
	if pol := m.Settings.Policies; pol != nil {
		switch {
		case in.FaultBy == "store" && in.Type != "refusal":
			policy = pol.StoreFault
			if policy == nil {
				policy = &integrations.CostPolicy{Rule: "store"}
			}
		case in.Type == "refusal":
			policy = &pol.Refusal
		case in.Type == "return":
			policy = &pol.Returns
		default:
			policy = &pol.Exchange
		}
	} else if in.FaultBy == "store" && in.Type != "refusal" {
		policy = &integrations.CostPolicy{Rule: "store"}
	}
	return cost, applyCostPolicy(policy, cost), m.Name, policy
}

// applyCostPolicy is the customer's part of a shipping cost by a who-pays rule (the customer pays
// it all when no rule was set); a fixed part never exceeds the cost itself, the window's own rule.
func applyCostPolicy(p *integrations.CostPolicy, cost money.Piasters) money.Piasters {
	rule := "customer_full"
	if p != nil && p.Rule != "" {
		rule = p.Rule
	}
	switch rule {
	case "store":
		return 0
	case "customer_half":
		return half(cost)
	case "customer_fixed":
		return min(max(p.FixedAmount, 0), max(cost, 0))
	}
	return cost
}

// half is half a cost rounded to whole pounds, as the window shows it (Math.round(cost / 2)).
func half(v money.Piasters) money.Piasters {
	return money.Piasters(math.Round(float64(v)/200) * 100)
}

// payerOf is the payer that matches a share of a cost, so the window opens on the policy.
func payerOf(share, cost money.Piasters) string {
	switch {
	case share <= 0:
		return "store"
	case share == cost:
		return "customer"
	case share == half(cost):
		return "half"
	}
	return "fixed"
}

// computeMoney is the case's money from the merchant's choices.
func computeMoney(in moneyInput) CaseMoney {
	m := CaseMoney{ItemsValue: ItemsValue(in.Items)}
	var policy *integrations.CostPolicy
	m.SuggestedCost, m.SuggestedShare, m.MethodName, policy = suggestShipping(in)
	m.ShippingCost = max(m.SuggestedCost, 0)
	if in.Choices.ShippingCost != nil {
		m.ShippingCost = max(*in.Choices.ShippingCost, 0)
	}

	if in.Type == "exchange" {
		for i, r := range in.Replacements {
			if i < len(in.Items) {
				m.Difference += (r.UnitPrice - in.Items[i].UnitPrice) * money.Piasters(in.Items[i].Quantity)
			}
		}
	}
	available := max(in.OrderNet-in.Promised, 0)
	switch in.Type {
	case "refusal":
		m.PaidDefault = available
	case "return":
		m.PaidDefault = max(min(m.ItemsValue, available), 0)
	default:
		m.PaidDefault = max(-m.Difference, 0)
		if in.HasOrder {
			m.PaidDefault = min(m.PaidDefault, available)
		}
	}
	m.Paid = m.PaidDefault
	if in.Choices.PaidOverride != nil {
		m.Paid = min(max(*in.Choices.PaidOverride, 0), m.PaidDefault)
	}

	m.Payer = in.Choices.Payer
	if m.Payer == "" {
		// The payer that matches the policy's share of the cost in effect, so the window opens on
		// it; a typed cost keeps the same rule. Before, the suggested share of the carrier's own
		// price decided it, so a typed cost below the suggestion left the customer paying more
		// than the trip costs.
		m.Payer = payerOf(applyCostPolicy(policy, m.ShippingCost), m.ShippingCost)
	}
	var share money.Piasters
	switch m.Payer {
	case "store":
	case "customer":
		share = m.ShippingCost
	case "half":
		share = half(m.ShippingCost)
	default:
		// The policy's share of the cost in effect (never above it).
		share = applyCostPolicy(policy, m.ShippingCost)
		if in.Choices.Payer == "fixed" {
			share = min(max(in.Choices.FixedShare, 0), m.ShippingCost)
		}
	}
	m.CustomerShare = share
	if in.Type == "refusal" && m.Paid > 0 {
		switch in.Choices.DepositChoice {
		case "keep":
			m.CustomerShare = m.Paid
		case "refund_all":
			m.CustomerShare = 0
		}
	}
	if hasCustomerDamage(in.Items) {
		m.Surcharge = max(in.Choices.Surcharge, 0)
	}
	m.Balance = m.Paid - m.CustomerShare - m.Surcharge
	if in.Type == "exchange" {
		// What the replacement order collects at the door: its total (the price difference, the
		// customer's share and the surcharge) less the returned pieces' credit — CreateExchangeOrder
		// computes the same on the order. The difference is inside it once: a cheaper replacement
		// lowers the collection, and what the store owes back is the case's Balance.
		m.ExchangeDue = max(m.Difference+m.CustomerShare+m.Surcharge, 0)
		m.MoneyStatus = "none"
		if m.Balance > 0 {
			m.MoneyStatus = "refund_pending"
		}
	} else {
		m.MoneyStatus = DefaultMoneyStatus(m.Balance)
	}
	return m
}

// caseMoneyInTx computes a case's money inside the caller's transaction: the order's ledger, the
// store's shipping methods and the merchant's choices. Errors use the return window's fields.
func caseMoneyInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, c ReturnCase, original *orders.OrderView,
	replacements []orders.ReplacementItem, choices MoneyChoices, excludeCaseID string) (CaseMoney, FieldErrors, error) {
	apps, err := integrations.ListInTx(ctx, tx, tid)
	if err != nil {
		return CaseMoney{}, nil, err
	}
	in := moneyInput{Type: c.Type, FaultBy: c.FaultBy, Governorate: c.Governorate, Items: c.Items,
		Replacements: replacements, Apps: apps, Choices: choices}
	if original != nil {
		in.OrderNet = original.MoneySummary.Net
		in.HasOrder = true
		in.Area = original.CustomerArea
		in.Carrier = original.Carrier
		// What earlier open cases of this order already promise the customer (the case being
		// edited is not counted against itself).
		if err := tx.QueryRow(ctx, `SELECT COALESCE(SUM(GREATEST(paid_by_customer_piasters
			- customer_share_piasters - surcharge_piasters, 0)), 0)::bigint FROM return_cases
			WHERE tenant_id = $1 AND order_id = coco_uuid($2) AND money_status = 'refund_pending'
			AND ($3 = '' OR id <> coco_uuid($3))`, tid, original.ID, excludeCaseID).Scan(&in.Promised); err != nil {
			return CaseMoney{}, nil, err
		}
	}
	m := computeMoney(in)
	errs := FieldErrors{}
	if choices.Payer == "fixed" && choices.FixedShare > m.ShippingCost {
		errs["share"] = "ما يدفعه العميل من الشحن لا يزيد على تكلفة الشحن."
	}
	return m, errs, nil
}

// QuoteRequest is the return window's question: the case so far, the replacements and the
// merchant's choices; EditID is the case being edited (its paid amount and settled status stay).
type QuoteRequest struct {
	RegisterRequest
	EditID string `json:"editId"`
}

// Quote computes a case's money for the return window; nothing is saved.
func (s *Store) Quote(ctx context.Context, tid uuid.UUID, req QuoteRequest) (CaseMoney, FieldErrors, error) {
	var m CaseMoney
	var errs FieldErrors
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		c := req.Case
		var prev *ReturnCase
		if req.EditID != "" {
			p, err := loadCase(ctx, tx, tid, req.EditID)
			if err != nil {
				return err
			}
			prev = &p
			c.OrderID, c.Type = p.OrderID, p.Type
			if c.Governorate == "" {
				c.Governorate = p.Governorate
			}
		}
		var original *orders.OrderView
		if c.OrderID != "" {
			o, err := s.orders.GetInTx(ctx, tx, tid, c.OrderID)
			if err != nil {
				return err
			}
			original = &o
			if c.Governorate == "" {
				c.Governorate = o.CustomerGovernorate
			}
			PricesFromOrder(c.Items, o.Items)
		}
		var err error
		m, errs, err = caseMoneyInTx(ctx, tx, tid, c, original, req.Replacements, req.Money, req.EditID)
		if err != nil || prev == nil {
			return err
		}
		// An edit keeps what the customer paid; a settled status stays (Update, audit A32).
		m.Paid = prev.PaidByCustomer
		m.Balance = m.Paid - m.CustomerShare - m.Surcharge
		m.MoneyStatus = DefaultMoneyStatus(m.Balance)
		if settledMoney[prev.MoneyStatus] {
			m.MoneyStatus = prev.MoneyStatus
		}
		return nil
	})
	return m, errs, err
}

// hasCustomerDamage says whether a piece came back damaged by the customer (a surcharge may apply).
func hasCustomerDamage(items []ReturnItem) bool {
	for _, it := range items {
		if it.Condition == "customer_damaged" {
			return true
		}
	}
	return false
}

// lineValue is one piece line's value (price x quantity) when both are sane and the product fits
// in money.Piasters.
func lineValue(price money.Piasters, qty int) (uint64, bool) {
	if qty < 1 || price < 0 {
		return 0, false
	}
	hi, lo := bits.Mul64(uint64(price), uint64(qty))
	if hi != 0 {
		return 0, false
	}
	return lo, true
}

// addValue adds one line's value to the running sum, false when the sum no longer fits.
func addValue(sum, v uint64) (uint64, bool) {
	next, carry := bits.Add64(sum, v, 0)
	if carry != 0 || next > math.MaxInt64 {
		return 0, false
	}
	return next, true
}

// itemsFit says the returned pieces' value fits in money.Piasters (productsTotalFits refuses the
// same on the create page): a wrapped value would corrupt the case's money, and a negative price
// is no price a real order carries.
func itemsFit(items []ReturnItem) bool {
	var sum uint64
	for _, it := range items {
		v, ok := lineValue(it.UnitPrice, it.Quantity)
		if !ok {
			return false
		}
		if sum, ok = addValue(sum, v); !ok {
			return false
		}
	}
	return true
}

// replacementsFit says an exchange's replacements' value fits in money.Piasters: the replacement
// order's total is this value plus the share and the surcharge.
func replacementsFit(items []orders.ReplacementItem) bool {
	var sum uint64
	for _, it := range items {
		v, ok := lineValue(it.UnitPrice, it.Quantity)
		if !ok {
			return false
		}
		if sum, ok = addValue(sum, v); !ok {
			return false
		}
	}
	return true
}

// piecesError says why a case's pieces or an exchange's replacements cannot be saved: their value
// must fit (itemsFit), and the replacements pair one to one with the returned pieces — the
// replacement order charges exactly what the case's money records, so a missing or extra piece
// would make the two disagree.
func piecesError(caseType string, items []ReturnItem, replacements []orders.ReplacementItem) string {
	if !itemsFit(items) {
		return "راجع القطع: الكمية واحد على الأقل والسعر صحيح."
	}
	if caseType != "exchange" || len(replacements) == 0 {
		return ""
	}
	if len(replacements) != len(items) {
		return "اختر القطعة البديلة لكل قطعة."
	}
	if !replacementsFit(replacements) {
		return "راجع القطع البديلة: الكمية واحد على الأقل والسعر صحيح."
	}
	for i := range items {
		if replacements[i].Quantity != items[i].Quantity {
			return "كمية القطعة البديلة تكون مثل كمية القطعة المرتجعة."
		}
	}
	return ""
}

// receiveError says why pieces cannot be received: the inspection list replaces the case's
// pieces, so it is checked like the register window's (a quantity below one or an unknown
// condition would move the wrong stock or write a wrong damaged record).
func receiveError(items, caseItems []ReturnItem) string {
	registered := map[string]int{}
	for _, it := range caseItems {
		registered[it.Name+"|"+it.Variant] += it.Quantity
	}
	arrived := map[string]int{}
	for _, it := range items {
		if it.Quantity < 1 || ConditionLabels[it.Condition] == "" {
			return "راجع القطع: الكمية واحد على الأقل وحالة كل قطعة."
		}
		key := it.Name + "|" + it.Variant
		arrived[key] += it.Quantity
		if arrived[key] > registered[key] {
			// Inspection may find fewer pieces or another condition, never other pieces:
			// anything else would restock or write off stock the case never carried.
			return it.Name + ": القطع الواصلة أكثر من قطع الحالة المسجلة."
		}
	}
	return ""
}

// carrierApp is the installed shipping app with this id, or nil (a store courier "courier:NAME",
// a removed company).
func carrierApp(apps []integrations.Integration, id string) *integrations.Integration {
	for i := range apps {
		if apps[i].ID == id && apps[i].Kind == "shipping" && apps[i].Installed {
			return &apps[i]
		}
	}
	return nil
}
