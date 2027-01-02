package orders

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/customers"
	"coco/services/api/internal/db"
	"coco/services/api/internal/discounts"
	"coco/services/api/internal/platform/egypt"
	"coco/services/api/internal/platform/money"
)

// ErrNotFound is returned when the order does not exist for this store.
var ErrNotFound = errors.New("هذا الطلب غير موجود. ربما حُذف.")

// ValidationError carries field messages for a 422 answer.
type ValidationError struct{ Fields FieldErrors }

func (e *ValidationError) Error() string { return "validation" }

func mapErr(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	return err
}

// Store saves and reads orders in PostgreSQL. Every call runs in one tenant transaction.
type Store struct {
	pool *pgxpool.Pool
	now  func() time.Time
	loc  *time.Location // the store's day boundaries for period filters
	// returnCases reads the open return cases of the orders listed, for the refund rules
	// (internal/returns sets it; a step never loads the whole store's cases).
	returnCases func(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderIDs []string) ([]ReturnCaseMoney, error)
	// billing prices shipments and charges carrier accounts (internal/integrations).
	billing CarrierBilling
	// pricer prices dashboard orders (internal/pricing; nil until main sets it).
	pricer   Pricer
	sweepDue db.DueList // the stores with timed work (Sweep runs on one goroutine)
}

// NewStore returns the orders store. Days are counted in Cairo time.
func NewStore(pool *pgxpool.Pool) *Store {
	loc := egypt.Cairo
	none := func(context.Context, pgx.Tx, uuid.UUID, []string) ([]ReturnCaseMoney, error) { return nil, nil }
	return &Store{pool: pool, now: time.Now, loc: loc, returnCases: none, billing: noCarrierBilling{},
		sweepDue: db.DueList{Table: "orders_sweep_due", Has: `EXISTS (SELECT 1 FROM orders WHERE tenant_id = $1 AND sweep_due)`}}
}

// ruleContext reads what the rules need from outside the order: whether WhatsApp can be used and
// the open return cases of the orders listed (audit A24: only these orders', never the store's).
func (s *Store) ruleContext(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderIDs []string) (RuleContext, error) {
	fs, err := loadFlowSettings(ctx, tx, tid)
	if err != nil {
		return RuleContext{}, err
	}
	return s.ruleContextWith(ctx, tx, tid, fs, orderIDs)
}

// ruleContextWith is ruleContext with the settings already read (a step reads them once, audit A24).
func (s *Store) ruleContextWith(ctx context.Context, tx pgx.Tx, tid uuid.UUID, fs flowSettings, orderIDs []string) (RuleContext, error) {
	ready, confirmReady, err := whatsappReady(ctx, tx, tid, fs)
	if err != nil {
		return RuleContext{}, err
	}
	cases, err := s.returnCases(ctx, tx, tid, orderIDs)
	return RuleContext{WhatsAppReady: ready, ConfirmReady: confirmReady, ReturnCases: cases}, err
}

// Page is one page of the order list.
type Page struct {
	Orders    []OrderView `json:"orders"`
	Total     int         `json:"total"`
	Page      int         `json:"page"`
	PageSize  int         `json:"pageSize"`
	TabCounts TabCounts   `json:"tabCounts"`
}

// List returns one page of orders matching the filters, newest first, with the tab counters.
func (s *Store) List(ctx context.Context, tid uuid.UUID, p ListParams) (Page, error) {
	page := Page{Orders: []OrderView{}, Page: p.Page, PageSize: p.Limit, TabCounts: TabCounts{}}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		where, args := p.whereClause()
		args[0] = tid
		if p.Review != "" {
			if err := readReviewCounts(ctx, tx, tid, page.TabCounts); err != nil {
				return err
			}
		} else if err := readTabCounts(ctx, tx, tid, page.TabCounts); err != nil {
			return err
		}
		// The page's ids first, then only those rows: the index answers a far page of a big store
		// without reading the orders before it. A search reads every order's words, so it counts in the
		// same pass (measured 2027-01-02, 200,000 orders: page 320 to 15 ms, search 290 to 90 ms).
		searching, counted := p.Search != "", "0"
		if searching {
			counted = "COUNT(*) OVER ()"
		}
		pageArgs := append(append([]any{}, args...), p.Limit, (p.Page-1)*p.Limit)
		rows, err := tx.Query(ctx, fmt.Sprintf(`SELECT id, %s FROM orders o WHERE %s ORDER BY created_at DESC, id LIMIT $%d OFFSET $%d`,
			counted, where, len(pageArgs)-1, len(pageArgs)), pageArgs...)
		if err != nil {
			return err
		}
		picked, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (id uuid.UUID, err error) {
			return id, row.Scan(&id, &page.Total)
		})
		if err != nil {
			return err
		}
		if p.onlyTab() {
			page.Total = page.TabCounts[p.Tab]
		} else if !searching || len(picked) == 0 { // a page past the last one has no row to carry the count
			if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM orders o WHERE `+where, args...).Scan(&page.Total); err != nil {
				return err
			}
		}
		rows, err = tx.Query(ctx, `SELECT `+orderColumns+` FROM orders o WHERE tenant_id = $1 AND id = ANY($2) ORDER BY created_at DESC, id`, tid, picked)
		if err != nil {
			return err
		}
		var list []FullOrder
		for rows.Next() {
			o, err := scanOrder(rows)
			if err != nil {
				rows.Close()
				return err
			}
			list = append(list, o)
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}
		if err := loadChildren(ctx, tx, tid, list); err != nil {
			return err
		}
		ids := make([]string, len(list))
		for i, o := range list {
			ids[i] = o.ID
		}
		rc, err := s.ruleContext(ctx, tx, tid, ids)
		if err != nil {
			return err
		}
		flags, err := loadFlags(ctx, tx, tid, ids)
		if err != nil {
			return err
		}
		for _, o := range list {
			v := viewOf(o, rc)
			if f, ok := flags[o.ID]; ok {
				v.Flags = &f
			}
			page.Orders = append(page.Orders, v)
		}
		return nil
	})
	return page, err
}

// compactTabCountsAt is how many appended counter changes a store may gather before a list call
// folds them into one row per counter.
const compactTabCountsAt = 200

// compactTabCounts folds a store's appended counter changes into one row per counter once they
// pile up. Only one call per store does it at a time (a transaction advisory lock, others skip);
// changes appended meanwhile are not in the deleted set and stay as they are.
const compactTabCounts = `WITH gate AS (
		SELECT pg_try_advisory_xact_lock(hashtext('order_tab_counts:' || $1::uuid::text)) AS ok
		WHERE (SELECT COUNT(*) FROM order_tab_counts WHERE tenant_id = $1) > $2),
	del AS (DELETE FROM order_tab_counts WHERE tenant_id = $1 AND (SELECT ok FROM gate) RETURNING *)
	INSERT INTO order_tab_counts (tenant_id, status_view, waits_for_transfer, needs_action, n)
	SELECT tenant_id, status_view, waits_for_transfer, needs_action, SUM(n) FROM del
	GROUP BY 1, 2, 3, 4 HAVING SUM(n) <> 0`

// readTabCounts fills the tab counters (kept numbers, never counted).
func readTabCounts(ctx context.Context, tx pgx.Tx, tid uuid.UUID, out TabCounts) error {
	if _, err := tx.Exec(ctx, compactTabCounts, tid, compactTabCountsAt); err != nil {
		return err
	}
	counts, err := tx.Query(ctx, tabCountsQuery, tid)
	if err != nil {
		return err
	}
	defer counts.Close()
	for counts.Next() {
		var tab string
		var n int
		if err := counts.Scan(&tab, &n); err != nil {
			return err
		}
		out[tab] = n
	}
	return counts.Err()
}

// Get returns one order with everything the dashboard shows for it.
func (s *Store) Get(ctx context.Context, tid uuid.UUID, id string) (OrderView, error) {
	var v OrderView
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		o, err := loadOrder(ctx, tx, tid, id, false)
		if err != nil {
			return err
		}
		rc, err := s.ruleContext(ctx, tx, tid, []string{o.ID})
		if err != nil {
			return err
		}
		v = viewOf(o, rc)
		flags, err := loadFlags(ctx, tx, tid, []string{o.ID})
		if f, ok := flags[o.ID]; ok {
			v.Flags = &f
		}
		return err
	})
	return v, err
}

// GetInTx reads one order inside the caller's transaction with the row locked, for callers that
// check the order and then write in the same transaction (returns' registration and settle). Reads
// that never write use ViewInTx (a locked read would block the order's steps for nothing, audit A29).
func (s *Store) GetInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, id string) (OrderView, error) {
	o, err := loadOrder(ctx, tx, tid, id, true)
	if err != nil {
		return OrderView{}, err
	}
	rc, err := s.ruleContext(ctx, tx, tid, []string{o.ID})
	if err != nil {
		return OrderView{}, err
	}
	return viewOf(o, rc), nil
}

// ViewInTx reads one order inside the caller's transaction without locking it.
func (s *Store) ViewInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, id string) (OrderView, error) {
	o, err := loadOrder(ctx, tx, tid, id, false)
	if err != nil {
		return OrderView{}, err
	}
	rc, err := s.ruleContext(ctx, tx, tid, []string{o.ID})
	if err != nil {
		return OrderView{}, err
	}
	return viewOf(o, rc), nil
}

// Create validates and saves a new order: the order, its products, the first money line (a
// transfer that already arrived), the discount use and the creation line of its activity log.
func (s *Store) Create(ctx context.Context, tid uuid.UUID, req CreateRequest, actor string) (OrderView, error) {
	var v OrderView
	err := db.WithTenantTxAgain(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var err error
		v, err = s.CreateInTx(ctx, tx, tid, req, actor)
		return err
	})
	return v, err
}

// CreateInTx is Create inside the caller's transaction (an exchange creates its replacement order
// in the same transaction as the return case).
func (s *Store) CreateInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, req CreateRequest, actor string) (OrderView, error) {
	if errs := req.Validate(); len(errs) > 0 {
		return OrderView{}, &ValidationError{Fields: errs}
	}
	// A transfer the request says already arrived must never confirm two orders (audit A19).
	if req.Transfer != nil && req.Transfer.Arrived {
		ref := cleanReference(req.Transfer.Reference)
		amount := req.Total
		if req.PaymentPlan == "deposit" {
			amount = min(req.DepositAmount, req.Total)
		}
		used, err := transferUsedBy(ctx, tx, tid, ref, lastFour(ref), amount, false, "")
		if err != nil {
			return OrderView{}, err
		}
		if used != "" {
			return OrderView{}, &ValidationError{Fields: FieldErrors{"reference": "رقم العملية هذا مسجّل على طلب آخر."}}
		}
	}
	now := s.now()
	var codeDiscount money.Piasters
	if req.DiscountCode != "" {
		amount, blocked, err := discounts.UseInTx(ctx, tx, tid, req.DiscountCode, req.ProductsSubtotal(), now.In(s.loc).Format("2006-01-02"))
		if err != nil {
			return OrderView{}, err
		}
		if blocked != "" {
			return OrderView{}, &ValidationError{Fields: FieldErrors{"coupon": blocked}}
		}
		codeDiscount = amount
	}
	prepay := DefaultPrepay()
	if req.Transfer != nil && req.Transfer.Channel != "" {
		p, err := LoadPrepay(ctx, tx, tid, req.Transfer.Channel)
		if err != nil {
			return OrderView{}, err
		}
		prepay = p
	}
	o := req.newOrder(codeDiscount, prepay, now)
	var err error
	o.Date = now.In(s.loc).Format("2006/01/02 15:04")
	if err := lockAlike(ctx, tx, tid, o, req.CartID); err != nil {
		return OrderView{}, err
	}
	if err := fillCustomerRecord(ctx, tx, tid, &o); err != nil {
		return OrderView{}, err
	}
	// The order has no id yet, so no return case can be open for it (audit A24 reads only these).
	rc, err := s.ruleContext(ctx, tx, tid, nil)
	if err != nil {
		return OrderView{}, err
	}
	o, d := derive(o, rc)
	flow, err := loadFlowSettings(ctx, tx, tid)
	if err != nil {
		return OrderView{}, err
	}
	// The number is taken as late as it can be: its counter row stays locked until the commit, so
	// orders of one store wait for each other only from here on, not through the customer and rule
	// reads above (load test 2026-12-10: the counter was the top wait). A store's checkout took it
	// already (TakeNumbers) and waits for nobody.
	if o.OrderNumber = req.Numbers.Order; o.OrderNumber == "" {
		if o.OrderNumber, err = nextOrderNumber(ctx, tx, tid); err != nil {
			return OrderView{}, err
		}
	}
	if err := saveOrderCustomer(ctx, tx, tid, o, req.Numbers.Customer); err != nil {
		return OrderView{}, err
	}
	if o.ID, err = insertOrder(ctx, tx, tid, o, d); err != nil {
		return OrderView{}, err
	}
	if err := replaceItems(ctx, tx, tid, o.ID, o.Items); err != nil {
		return OrderView{}, err
	}
	if err := appendLedger(ctx, tx, tid, o.ID, o.Ledger, now); err != nil {
		// Two orders created with one reference race past the check above; the database's index
		// refuses the second line (migration 0051) and the create form gets the same field error.
		if errors.Is(err, errTransferRefUsed) {
			return OrderView{}, &ValidationError{Fields: FieldErrors{"reference": errTransferRefUsed.Message}}
		}
		return OrderView{}, err
	}
	// The creation line itself is not stored: the dashboard draws it from the order's date and source.
	if o.PreviousDue > 0 {
		line := OrderEvent{Kind: "money", Text: fmt.Sprintf("أُضيف %s مستحق على العميل من مرتجع سابق", o.PreviousDue.Format())}
		if err := appendHistory(ctx, tx, tid, o.ID, []OrderEvent{line}, now); err != nil {
			return OrderView{}, err
		}
		if err := markCarriedCases(ctx, tx, tid, customers.NormalizePhone(o.CustomerPhone), o.OrderNumber); err != nil {
			return OrderView{}, err
		}
	}
	// Same as the create page: confirm by phone at once when asked (a missing transfer blocks
	// it), otherwise start the confirmation rules.
	st, err := s.beginStepWith(ctx, tx, tid, o.ID, Actor{Name: actor, Member: actor != "المتجر"}, flow)
	if err != nil {
		return OrderView{}, err
	}
	st.created = true
	confirmed := false
	if req.StartConfirmed && CheckAction(WithDerived(st.order), "confirm", st.rules) == "" {
		if err := stepConfirm(st, ActionInput{AllowShortage: true, Channel: "phone"}); err != nil {
			return OrderView{}, err
		}
		confirmed = true
	}
	if !confirmed {
		if err := screen(st, req.Suspect, req.Check, req.CartID); err != nil {
			return OrderView{}, err
		}
	}
	if !confirmed && !Held(st.order) {
		if err := startConfirmation(st); err != nil {
			return OrderView{}, err
		}
	}
	// An order that waits for a transfer: the customer gets the payment page on WhatsApp.
	if err := sendPaymentLink(st); err != nil {
		return OrderView{}, err
	}
	return s.finishStep(st)
}

// nextOrderNumber continues the store's numbering (OR-10401, OR-10402, ...; see numbering in docs).
// The count lives in op_counters (kind "OR") and only goes up, so the number of a deleted order is
// never given again: before, it was the highest existing number + 1, and a refusal case kept
// pointing at a deleted order's number that a new order had taken (third live review, H-2). The
// counter starts from the store's highest order (read once), and its row lock makes two orders created at the
// same moment get different numbers.
func nextOrderNumber(ctx context.Context, tx pgx.Tx, tid uuid.UUID) (string, error) {
	var n int64
	// The store's highest order is read only once, when its counter row is first made: reading it on
	// every order took about a second on a store of 200,000 orders while the counter row stayed locked,
	// so a busy store's checkouts queued behind each other (load test 2026-12-08).
	err := tx.QueryRow(ctx, `UPDATE op_counters SET last = last + 1 WHERE tenant_id = $1 AND kind = 'OR' RETURNING last`, tid).Scan(&n)
	if err == nil {
		return fmt.Sprintf("OR-%d", n), nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return "", err
	}
	err = tx.QueryRow(ctx, `INSERT INTO op_counters (tenant_id, kind, last)
		VALUES ($1, 'OR', (SELECT COALESCE(MAX(substring(order_number FROM '[0-9]+$')::bigint), 10400) + 1 FROM orders WHERE tenant_id = $1))
		ON CONFLICT (tenant_id, kind) DO UPDATE SET last = GREATEST(op_counters.last + 1, EXCLUDED.last)
		RETURNING last`, tid).Scan(&n)
	return fmt.Sprintf("OR-%d", n), err
}

// fillCustomerRecord copies the customer's history (by phone) onto the new order, as the
// dashboard shows it in the customer accordion, with the delivery rate and tier of
// customer_rating (a new customer keeps 100 in deliverySuccessRate, shown as "عميل جديد").
func fillCustomerRecord(ctx context.Context, tx pgx.Tx, tid uuid.UUID, o *FullOrder) error {
	rated, err := customers.RateWithPlatform(ctx, tx, tid, o.CustomerPhone)
	if err != nil {
		return err
	}
	o.DeliverySuccessRate, o.CustomerTier, o.CustomerPlatformTier = rated.Store.RateOr(100), rated.Tier, rated.Platform.Tier
	var delivered, refused, open int
	err = tx.QueryRow(ctx, `SELECT delivered_orders, refused_orders, open_orders FROM customers
		WHERE tenant_id = $1 AND `+samePhone, tid, customers.NormalizePhone(o.CustomerPhone)).Scan(&delivered, &refused, &open)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	o.CustomerDeliveredOrders, o.CustomerRefusedOrders, o.CustomerOpenOrders = &delivered, &refused, &open
	return nil
}
