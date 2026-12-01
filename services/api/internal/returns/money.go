package returns

import (
	"context"
	"math"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/db"
	"koko/services/api/internal/integrations"
	"koko/services/api/internal/orders"
	"koko/services/api/internal/platform/money"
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
	// Carrier is the shipping method that carried the order (its prices are the return trip's).
	Carrier string
	Apps    []integrations.Integration
	Choices MoneyChoices
}

// suggestShipping is the return or exchange price of the company that carried the order, and the
// customer's part by its policy. The trip back is charged to that company's account, so its own
// prices count (2026-12-02 review: before, the method serving the governorate today was used, even
// when another company carried the order). Without one (a store courier, a removed company) the
// method serving the governorate is used. A store fault on a return or an exchange follows the
// store-fault rule, the store by default.
func suggestShipping(in moneyInput) (cost, share money.Piasters, method string) {
	m := carrierApp(in.Apps, in.Carrier)
	if m == nil {
		m = integrations.ServingMethod(in.Apps, in.Governorate)
	}
	if m == nil {
		return 0, 0, ""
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
	var policy *integrations.CostPolicy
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
	return cost, applyCostPolicy(policy, cost), m.Name
}

// applyCostPolicy is the customer's part of a shipping cost by a who-pays rule (the customer pays
// it all when no rule was set).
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
		return p.FixedAmount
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
	m.SuggestedCost, m.SuggestedShare, m.MethodName = suggestShipping(in)
	m.ShippingCost = m.SuggestedCost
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
	switch in.Type {
	case "refusal":
		m.PaidDefault = max(in.OrderNet, 0)
	case "return":
		m.PaidDefault = max(min(m.ItemsValue, in.OrderNet), 0)
	default:
		m.PaidDefault = max(-m.Difference, 0)
	}
	m.Paid = m.PaidDefault
	if in.Choices.PaidOverride != nil {
		m.Paid = min(max(*in.Choices.PaidOverride, 0), m.PaidDefault)
	}

	m.Payer = in.Choices.Payer
	if m.Payer == "" {
		m.Payer = payerOf(m.SuggestedShare, m.ShippingCost)
	}
	var share money.Piasters
	switch m.Payer {
	case "store":
	case "customer":
		share = m.ShippingCost
	case "half":
		share = half(m.ShippingCost)
	default:
		share = m.SuggestedShare
		if in.Choices.Payer == "fixed" {
			share = max(in.Choices.FixedShare, 0)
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
		m.ExchangeDue = max(m.Difference+m.CustomerShare+m.Surcharge-max(-m.Difference, 0), 0)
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
	replacements []orders.ReplacementItem, choices MoneyChoices) (CaseMoney, FieldErrors, error) {
	apps, err := integrations.ListInTx(ctx, tx, tid)
	if err != nil {
		return CaseMoney{}, nil, err
	}
	in := moneyInput{Type: c.Type, FaultBy: c.FaultBy, Governorate: c.Governorate, Items: c.Items,
		Replacements: replacements, Apps: apps, Choices: choices}
	if original != nil {
		in.OrderNet = original.MoneySummary.Net
		in.Area = original.CustomerArea
		in.Carrier = original.Carrier
	}
	m := computeMoney(in)
	errs := FieldErrors{}
	if choices.Payer == "fixed" && m.ShippingCost > 0 && choices.FixedShare > m.ShippingCost {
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
		m, errs, err = caseMoneyInTx(ctx, tx, tid, c, original, req.Replacements, req.Money)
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
