package returns

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/catalog"
	"coco/services/api/internal/customers"
	"coco/services/api/internal/db"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/egypt"
	"coco/services/api/internal/platform/money"
)

// Store saves return cases and keeps the original order, the stock, damaged goods, the customer
// record and the replacement order in step, in one transaction (Register, Update, Receive and
// the case money window in the dashboard).
type Store struct {
	pool   *pgxpool.Pool
	orders *orders.Store
	now    func() time.Time
	loc    *time.Location // the store's day boundaries (Cairo)
}

// NewStore returns the return cases store; it also gives the orders store its open cases reader.
// Days are counted in Cairo time, like the orders store.
func NewStore(pool *pgxpool.Pool, ordersStore *orders.Store) *Store {
	ordersStore.SetReturnCases(OpenCaseMoney)
	loc := egypt.Cairo
	return &Store{pool: pool, orders: ordersStore, now: time.Now, loc: loc}
}

// ValidationError carries the return window's field messages (422).
type ValidationError struct{ Fields FieldErrors }

func (e *ValidationError) Error() string { return "validation" }

// Get returns one case.
func (s *Store) Get(ctx context.Context, tid uuid.UUID, id string) (ReturnCase, error) {
	var c ReturnCase
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var err error
		c, err = loadCase(ctx, tx, tid, id)
		return err
	})
	return c, err
}

// RegisterRequest is what the return window saves: the case and, for a new exchange, the
// replacement pieces.
type RegisterRequest struct {
	Case         ReturnCase               `json:"case"`
	Replacements []orders.ReplacementItem `json:"replacements"`
	// Money is what the merchant chose; the case's amounts are computed from it (money.go).
	Money MoneyChoices `json:"money"`
}

// Register saves a new case: the original order moves to its new status, the trip is charged to
// the carrier, returns count on the customer record, a new exchange creates its replacement order,
// and pieces registered as already here are received now.
func (s *Store) Register(ctx context.Context, tid uuid.UUID, req RegisterRequest, actor orders.Actor) (ReturnCase, error) {
	c := req.Case
	// Links are the server's to make: a typed carried-to order or exchange link would mark
	// money as already carried to an order that never took it.
	c.CarriedToOrder, c.ExchangeOrderID, c.ExchangeOrderNumber = "", "", ""
	if errs := c.validate(true, len(req.Replacements)); len(errs) > 0 {
		return c, &ValidationError{Fields: errs}
	}
	// The money the pieces carry must fit in money.Piasters and an exchange's replacements must
	// pair with them, or the saved case and its replacement order would disagree (piecesError).
	if why := piecesError(c.Type, c.Items, req.Replacements); why != "" {
		return c, &ValidationError{Fields: FieldErrors{"items": why}}
	}
	var saved ReturnCase
	err := db.WithTenantTxAgain(ctx, s.pool, tid, func(tx pgx.Tx) error {
		c := c // its own copy: it may run again
		c.Items = slices.Clone(c.Items)
		var original *orders.OrderView
		if c.OrderID != "" {
			o, err := s.orders.GetInTx(ctx, tx, tid, c.OrderID)
			if err != nil {
				return err
			}
			if why := CaseTypeBlocked(o.DeliveryStatus, o.DeliveryStatusLabel, c.Type); why != "" {
				return &ValidationError{Fields: FieldErrors{"type": why}}
			}
			if why, err := overReturned(ctx, tx, tid, o, c, ""); err != nil || why != "" {
				if err != nil {
					return err
				}
				return &ValidationError{Fields: FieldErrors{"items": why}}
			}
			c.OrderNumber, c.CustomerName, c.CustomerPhone = o.OrderNumber, o.CustomerName, o.CustomerPhone
			if c.Governorate == "" {
				c.Governorate = o.CustomerGovernorate
			}
			original = &o
			PricesFromOrder(c.Items, o.Items)
		}
		if c.Date == "" {
			// The case's day is the store's Cairo day, never the server's UTC day.
			c.Date = s.now().In(s.loc).Format("2006-01-02")
		}
		m, errs, err := caseMoneyInTx(ctx, tx, tid, c, original, req.Replacements, req.Money, "")
		if err != nil {
			return err
		}
		if len(errs) > 0 {
			return &ValidationError{Fields: errs}
		}
		c.ShippingCost, c.CustomerShare, c.PaidByCustomer, c.Surcharge, c.MoneyStatus = m.ShippingCost, m.CustomerShare, m.Paid, m.Surcharge, m.MoneyStatus
		// A new case was never received (the request's flag is not the server's): pieces marked
		// as already here move now, so the record never says they arrived while nothing moved.
		wantReceive := c.Status == "received" || c.Status == "closed"
		c.Received = false

		var created *orders.FullOrder
		if original != nil && c.Type == "exchange" && len(req.Replacements) > 0 {
			o, err := s.orders.CreateExchangeOrder(ctx, tx, tid, original.ID, req.Replacements, ItemsValue(c.Items),
				c.CustomerShare, c.Surcharge, "طلب استبدال للطلب "+original.OrderNumber,
				"", "طلب استبدال للطلب "+original.OrderNumber, actor)
			if err != nil {
				return err
			}
			created = &o
			c.ExchangeOrderID, c.ExchangeOrderNumber = o.ID, o.OrderNumber
		}
		id, err := insertCase(ctx, tx, tid, c)
		if err != nil {
			return err
		}
		c.ID = id
		if wantReceive {
			if err := s.receive(ctx, tx, tid, &c, c.Items, c.Surcharge, c.Status, actor); err != nil {
				return err
			}
		}
		if original != nil {
			if err := s.applyToOrder(ctx, tx, tid, *original, c, actor); err != nil {
				return err
			}
			// The link line on the original comes after its status line, as in the dashboard.
			if created != nil {
				if err := s.orders.AddOrderNote(ctx, tx, tid, original.ID, "exchange", "أُنشئ طلب الاستبدال "+created.OrderNumber); err != nil {
					return err
				}
			}
		}
		saved, err = loadCase(ctx, tx, tid, id)
		return err
	})
	return saved, err
}

// applyToOrder writes the case on the original order: customer record, carrier charge, the case
// line, then the new status.
func (s *Store) applyToOrder(ctx context.Context, tx pgx.Tx, tid uuid.UUID, o orders.OrderView, c ReturnCase, actor orders.Actor) error {
	if c.Type != "refusal" {
		if _, err := tx.Exec(ctx, `UPDATE customers SET returned_orders = returned_orders + 1 WHERE tenant_id = $1
			AND phone_digits = $2`, tid, customers.NormalizePhone(o.CustomerPhone)); err != nil {
			return err
		}
	}
	billed, err := s.chargeTrip(ctx, tx, tid, c, o.Carrier, c.ShippingCost)
	if err != nil {
		return err
	}
	kind := "return"
	if c.Type == "exchange" {
		kind = "exchange"
	}
	text := fmt.Sprintf("سُجّلت حالة %s (%s) بقيمة %s%s (%s)", TypeLabels[c.Type], PiecesText(c.Items), ItemsValue(c.Items).Format(), billed, actor.Name)
	if err := s.orders.AddOrderNote(ctx, tx, tid, o.ID, kind, text); err != nil {
		return err
	}
	ordered := 0
	for _, it := range o.Items {
		ordered += it.Quantity
	}
	_, returned, err := returnedQuantities(ctx, tx, tid, o.ID, "")
	if err != nil {
		return err
	}
	return s.orders.ApplyReturnCase(ctx, tx, tid, o.ID, c.Type, c.Type == "refusal" || returned >= ordered, actor)
}

// chargeTrip takes a case's trip from the carrier's account, or gives back what it took (a negative
// change), and keeps on the case what really moved and where: the order's company, or how it is paid,
// may have changed since.
func (s *Store) chargeTrip(ctx context.Context, tx pgx.Tx, tid uuid.UUID, c ReturnCase, carrier string, change money.Piasters) (string, error) {
	if c.ChargedCarrier != "" {
		carrier = c.ChargedCarrier
	}
	change = max(change, -c.Charged)
	billed, moved, err := s.orders.ChargeCarrier(ctx, tx, tid, carrier, change)
	if err != nil || !moved {
		return billed, err
	}
	_, err = tx.Exec(ctx, `UPDATE return_cases SET charged_carrier = $3, charged_piasters = charged_piasters + $4
		WHERE tenant_id = $1 AND id = coco_uuid($2)`, tid, c.ID, carrier, change)
	return billed, err
}

// overReturned refuses pieces beyond what the order still has (a piece is never returned twice).
func overReturned(ctx context.Context, tx pgx.Tx, tid uuid.UUID, o orders.OrderView, c ReturnCase, exceptCaseID string) (string, error) {
	done, _, err := returnedQuantities(ctx, tx, tid, o.ID, exceptCaseID)
	if err != nil {
		return "", err
	}
	ordered := map[string]int{}
	for _, it := range o.Items {
		ordered[it.Name+"|"+it.Variant] += it.Quantity
	}
	// Duplicate lines of one piece are summed first: two lines of 1 against an order of 1
	// each passed alone and returned the piece twice. A refusal is capped the same way, so
	// receiving it can never restock pieces that were never shipped.
	want := map[string]int{}
	for _, it := range c.Items {
		want[it.Name+"|"+it.Variant] += it.Quantity
	}
	for _, it := range c.Items {
		key := it.Name + "|" + it.Variant
		left := ordered[key] - done[key]
		if want[key] > left {
			return fmt.Sprintf("%s: المتبقي في الطلب %d فقط.", it.Name, max(left, 0)), nil
		}
	}
	return "", nil
}

// Update edits a case from the return window. Pieces that arrive now are received.
func (s *Store) Update(ctx context.Context, tid uuid.UUID, id string, c ReturnCase, actor orders.Actor) (ReturnCase, error) {
	if errs := c.validate(false, 0); len(errs) > 0 {
		return c, &ValidationError{Fields: errs}
	}
	if why := piecesError(c.Type, c.Items, nil); why != "" {
		return c, &ValidationError{Fields: FieldErrors{"items": why}}
	}
	var saved ReturnCase
	err := db.WithTenantTxAgain(ctx, s.pool, tid, func(tx pgx.Tx) error {
		c := c // its own copy: it may run again
		c.Items = slices.Clone(c.Items)
		prev, err := loadCase(ctx, tx, tid, id)
		if err != nil {
			return err
		}
		// The type is identity too: the order's status, the customer's count, the carrier charge
		// and an exchange's replacement order were written for it at register, and a return
		// flipped into a refusal would un-count its pieces, so they could be returned again.
		c.Type = prev.Type
		// The share stays within the shipping cost, except a refusal keeping the deposit whose
		// share is the paid amount itself (checked against the saved case, never the request).
		keepDeposit := prev.Type == "refusal" && prev.PaidByCustomer > 0 && prev.CustomerShare == prev.PaidByCustomer
		if c.CustomerShare > c.ShippingCost && !(keepDeposit && c.CustomerShare <= prev.CustomerShare) {
			return &ValidationError{Fields: FieldErrors{"share": "ما يدفعه العميل من الشحن لا يزيد على تكلفة الشحن."}}
		}
		carrier := ""
		if prev.OrderID != "" {
			o, err := s.orders.GetInTx(ctx, tx, tid, prev.OrderID)
			if err != nil {
				return err
			}
			carrier = o.Carrier
			PricesFromOrder(c.Items, o.Items)
			if why, err := overReturned(ctx, tx, tid, o, c, id); err != nil || why != "" {
				if err != nil {
					return err
				}
				return &ValidationError{Fields: FieldErrors{"items": why}}
			}
		}
		// Identity, links and what already happened stay as they were.
		c.ID, c.OrderID, c.OrderNumber, c.CustomerName, c.CustomerPhone = prev.ID, prev.OrderID, prev.OrderNumber, prev.CustomerName, prev.CustomerPhone
		c.ExchangeOrderID, c.ExchangeOrderNumber, c.CarriedToOrder = prev.ExchangeOrderID, prev.ExchangeOrderNumber, prev.CarriedToOrder
		// Pieces already inspected moved stock, and an exchange's replacement was priced from
		// them: editing the pieces now would let the same piece be returned and refunded again.
		if prev.Received || prev.ExchangeOrderID != "" {
			c.Items = prev.Items
		}
		if prev.Received && c.Status != "received" && c.Status != "closed" {
			c.Status = prev.Status
		}
		// Settled money already moved (refunded, collected, carried, waived): its amounts are
		// history, or the case balance would drift from the ledger and the carried amount.
		if settledMoney[prev.MoneyStatus] {
			c.ShippingCost, c.CustomerShare, c.Surcharge = prev.ShippingCost, prev.CustomerShare, prev.Surcharge
		}
		wantReceive := (c.Status == "received" || c.Status == "closed") && !prev.Received
		c.Received = prev.Received
		// A surcharge is for pieces the customer damaged only, and never negative (a negative
		// amount would raise what the store owes the customer).
		if !hasCustomerDamage(c.Items) {
			c.Surcharge = 0
		} else {
			c.Surcharge = max(c.Surcharge, 0)
		}
		// Money moves only through the server's steps: what the customer paid stays, a settled
		// status stays, and an open one follows the balance (audit A32).
		c.PaidByCustomer = prev.PaidByCustomer
		if settledMoney[prev.MoneyStatus] {
			c.MoneyStatus = prev.MoneyStatus
		} else {
			c.MoneyStatus = DefaultMoneyStatus(c.CustomerBalance())
		}
		if err := updateCase(ctx, tx, tid, c); err != nil {
			return err
		}
		if change := c.ShippingCost - prev.ShippingCost; change != 0 && prev.OrderID != "" {
			billed, err := s.chargeTrip(ctx, tx, tid, prev, carrier, change)
			if err != nil {
				return err
			}
			if err := s.orders.AddOrderNote(ctx, tx, tid, prev.OrderID, "return", "أصبحت تكلفة شحن الحالة "+c.ShippingCost.Format()+billed); err != nil {
				return err
			}
		}
		if wantReceive {
			if err := s.receive(ctx, tx, tid, &c, c.Items, c.Surcharge, c.Status, actor); err != nil {
				return err
			}
		}
		saved, err = loadCase(ctx, tx, tid, id)
		return err
	})
	return saved, err
}

// ReceiveRequest is the inspection window: each piece's final condition and an optional surcharge.
type ReceiveRequest struct {
	Items     []ReturnItem   `json:"items"`
	Surcharge money.Piasters `json:"surcharge"`
	Status    string         `json:"status"` // received (default) or closed
}

// Receive records that a case's pieces arrived and were checked.
func (s *Store) Receive(ctx context.Context, tid uuid.UUID, id string, req ReceiveRequest, actor orders.Actor) (ReturnCase, error) {
	var saved ReturnCase
	err := db.WithTenantTxAgain(ctx, s.pool, tid, func(tx pgx.Tx) error {
		c, err := loadCase(ctx, tx, tid, id)
		if err != nil {
			return err
		}
		if c.Received {
			return &ValidationError{Fields: FieldErrors{"status": "وصلت قطع هذه الحالة وفُحصت من قبل."}}
		}
		items := req.Items
		if len(items) == 0 {
			items = c.Items
		}
		status := req.Status
		if status != "closed" {
			status = "received"
		}
		if err := s.receive(ctx, tx, tid, &c, items, req.Surcharge, status, actor); err != nil {
			return err
		}
		saved, err = loadCase(ctx, tx, tid, id)
		return err
	})
	return saved, err
}

// receive: good pieces back to the stock, damaged ones to damaged goods, a surcharge only when the
// customer damaged a piece (never negative), and the money status follows the new balance unless
// already settled (settledMoney, audit A32).
func (s *Store) receive(ctx context.Context, tx pgx.Tx, tid uuid.UUID, c *ReturnCase, items []ReturnItem, surcharge money.Piasters, status string, actor orders.Actor) error {
	if why := receiveError(items, c.Items); why != "" {
		return &ValidationError{Fields: FieldErrors{"items": why}}
	}
	priceOf := map[string]money.Piasters{}
	for _, it := range c.Items {
		priceOf[it.Name+"|"+it.Variant] = it.UnitPrice
	}
	for i := range items {
		items[i].UnitPrice = priceOf[items[i].Name+"|"+items[i].Variant]
	}
	surcharge = max(surcharge, 0)
	extra := money.Piasters(0)
	for _, it := range items {
		if it.Condition == "customer_damaged" {
			extra = surcharge
		}
	}
	c.Items, c.Surcharge, c.Status, c.Received = items, extra, status, true
	// Settled money stays settled: the settle and refund steps are the only way to these
	// statuses, and receiving the pieces never reopens them.
	if !settledMoney[c.MoneyStatus] {
		c.MoneyStatus = DefaultMoneyStatus(c.CustomerBalance())
	}
	if err := updateCase(ctx, tx, tid, *c); err != nil {
		return err
	}
	var good []orders.OrderItem
	var goodPieces, damagedPieces []ReturnItem
	// The damaged record's day is the store's Cairo day, never the server's UTC day.
	today := s.now().In(s.loc).Format("2006-01-02")
	for _, it := range items {
		if !IsDamaged(it.Condition) {
			good = append(good, orders.OrderItem{Name: it.Name, Variant: it.Variant, Quantity: it.Quantity, UnitPrice: it.UnitPrice})
			goodPieces = append(goodPieces, it)
			continue
		}
		damagedPieces = append(damagedPieces, it)
		cost, err := catalog.UnitCostInTx(ctx, tx, tid, it.Name, it.Variant)
		if err != nil {
			return err
		}
		reason := c.Reason
		if it.Condition == "customer_damaged" {
			reason = "أتلفها العميل"
			if c.Reason != "" {
				reason += ": " + c.Reason
			}
		}
		if _, err := tx.Exec(ctx, `INSERT INTO damaged_items (tenant_id, product_name, variant, quantity, unit_cost_piasters,
			source, order_number, return_id, reason, item_date, status) VALUES ($1, $2, $3, $4, $5, 'return', $6, $7::uuid, $8, $9, 'pending')`,
			tid, it.Name, it.Variant, it.Quantity, cost, c.OrderNumber, c.ID, reason, today); err != nil {
			return err
		}
	}
	text := "وصلت القطع المرتجعة وفُحصت"
	if len(goodPieces) > 0 {
		text += ": رجعت إلى المخزون " + PiecesText(goodPieces)
	}
	if len(damagedPieces) > 0 {
		text += "، وسُجّلت تالفة " + PiecesText(damagedPieces)
	}
	if extra > 0 {
		text += "، ومبلغ إضافي على العميل " + extra.Format()
	}
	return s.orders.ReturnPiecesToStock(ctx, tx, tid, c.OrderID, good, text, actor)
}

// SettleRequest settles a case's money from the returns page: collect (customer paid their share),
// carry forward to the next order, or waive. Refunds are the order step "refund" (owner's PIN).
type SettleRequest struct {
	Mode      string `json:"mode"` // collect | carry_forward | waive
	Channel   string `json:"channel"`
	Reference string `json:"reference"`
}

// Settle records how the case's money ended.
func (s *Store) Settle(ctx context.Context, tid uuid.UUID, id string, req SettleRequest, actor orders.Actor) (ReturnCase, error) {
	var saved ReturnCase
	err := db.WithTenantTxAgain(ctx, s.pool, tid, func(tx pgx.Tx) error {
		c, err := loadCase(ctx, tx, tid, id)
		if err != nil {
			return err
		}
		if c.MoneyStatus != "collect_pending" {
			return &ValidationError{Fields: FieldErrors{"money": "لا يوجد مبلغ مستحق على العميل في هذه الحالة."}}
		}
		amount := -c.CustomerBalance()
		switch req.Mode {
		case "collect":
			if strings.TrimSpace(req.Channel) == "" {
				return &ValidationError{Fields: FieldErrors{"channel": "اختر طريقة التحصيل."}}
			}
			if c.OrderID != "" {
				if err := s.orders.CollectCaseCharge(ctx, tx, tid, c.OrderID, amount, req.Channel, req.Reference, actor); err != nil {
					return err
				}
			}
			c.MoneyStatus = "collected"
		case "carry_forward":
			c.MoneyStatus = "carried_forward"
		case "waive":
			c.MoneyStatus = "waived"
		default:
			return &ValidationError{Fields: FieldErrors{"mode": "اختر طريقة تسوية المبلغ."}}
		}
		if err := updateCase(ctx, tx, tid, c); err != nil {
			return err
		}
		saved, err = loadCase(ctx, tx, tid, id)
		return err
	})
	return saved, err
}

// Delete removes a case that has not happened yet. Once pieces arrived or money settled,
// deleting would erase the over-return history and let the same pieces be returned and
// refunded again while the stock and the ledger keep the first time. The order goes back to what it
// was before the case.
func (s *Store) Delete(ctx context.Context, tid uuid.UUID, id string, actor orders.Actor) error {
	return db.WithTenantTxAgain(ctx, s.pool, tid, func(tx pgx.Tx) error {
		c, err := loadCase(ctx, tx, tid, id)
		if err != nil {
			return err
		}
		if c.Received || settledMoney[c.MoneyStatus] || c.ExchangeOrderID != "" || c.CarriedToOrder != "" {
			return &ValidationError{Fields: FieldErrors{"status": "وصلت قطع هذه الحالة أو سُوّي مبلغها، فلا تُحذف."}}
		}
		var billed, status string
		if c.OrderID != "" {
			// The order is held first: two cases of one order deleted at once must see each other.
			if _, err := s.orders.GetInTx(ctx, tx, tid, c.OrderID); err != nil {
				return err
			}
			if status, err = statusWithout(ctx, tx, tid, c); err != nil {
				return err
			}
			if billed, err = s.chargeTrip(ctx, tx, tid, c, "", -c.Charged); err != nil {
				return err
			}
		}
		if _, err := tx.Exec(ctx, `DELETE FROM return_cases WHERE tenant_id = $1 AND id = coco_uuid($2)`, tid, id); err != nil || c.OrderID == "" {
			return err
		}
		return s.orders.CancelReturnCase(ctx, tx, tid, c.OrderID, c.Type, status, c.CustomerPhone, billed, actor)
	})
}

// statusWithout is the status a case's order has without it, from the cases that stay; "" when a
// newer case decided the status, so an old refusal never undoes the one after it.
func statusWithout(ctx context.Context, tx pgx.Tx, tid uuid.UUID, c ReturnCase) (string, error) {
	var newer bool
	var last string // the last return or exchange that stays
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM return_cases o WHERE o.tenant_id = c.tenant_id AND o.order_id = c.order_id AND o.created_at > c.created_at),
			COALESCE((SELECT o.type FROM return_cases o WHERE o.tenant_id = c.tenant_id AND o.order_id = c.order_id AND o.id <> c.id
				AND o.type <> 'refusal' ORDER BY o.created_at DESC LIMIT 1), '')
		FROM return_cases c WHERE c.tenant_id = $1 AND c.id = coco_uuid($2)`, tid, c.ID).Scan(&newer, &last); err != nil {
		return "", err
	}
	switch {
	case c.Type == "refusal" && newer:
		return "", nil
	case c.Type == "refusal":
		return "shipped", nil
	case last == "exchange":
		return "exchanged", nil
	case last == "return":
		return "partial_return", nil
	}
	return "delivered", nil
}

// Carried returns the amounts a customer owes from earlier cases, waiting for their next order
// (carriedForPhone): the create page adds them as the order's previous due.
func (s *Store) Carried(ctx context.Context, tid uuid.UUID, phone string) ([]ReturnCase, error) {
	var list []ReturnCase
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var err error
		list, err = CarriedInTx(ctx, tx, tid, phone)
		return err
	})
	return list, err
}

// CarriedInTx is Carried inside the caller's transaction: the order's price adds these amounts on
// the server, and saving the order links the same cases to it (markCarriedCases).
func CarriedInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, phone string) ([]ReturnCase, error) {
	return queryCases(ctx, tx, tid, `tenant_id = $1 AND money_status = 'carried_forward' AND carried_to_order = ''
		AND customer_phone_digits = $2`, tid, customers.NormalizePhone(phone))
}
