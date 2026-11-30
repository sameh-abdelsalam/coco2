package orders

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"koko/services/api/internal/customers"
	"koko/services/api/internal/db"
	"koko/services/api/internal/discounts"
	"koko/services/api/internal/platform/money"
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
	// returnCases reads the open return cases the refund rules need. Return cases move to the
	// backend in phase O6, which sets this to read them; until then there are none.
	returnCases func(ctx context.Context, tx pgx.Tx, tid uuid.UUID) ([]ReturnCaseMoney, error)
	// billing prices shipments and charges carrier accounts (phase O5 sets the real one).
	billing CarrierBilling
	// pricer prices dashboard orders (internal/pricing; nil until main sets it).
	pricer Pricer
}

// NewStore returns the orders store. Days are counted in Cairo time.
func NewStore(pool *pgxpool.Pool) *Store {
	loc, err := time.LoadLocation("Africa/Cairo")
	if err != nil {
		loc = time.FixedZone("EET", 2*60*60)
	}
	none := func(context.Context, pgx.Tx, uuid.UUID) ([]ReturnCaseMoney, error) { return nil, nil }
	return &Store{pool: pool, now: time.Now, loc: loc, returnCases: none, billing: noCarrierBilling{}}
}

// ruleContext reads what the rules need from outside the order: whether WhatsApp can be used
// and the open return cases.
func (s *Store) ruleContext(ctx context.Context, tx pgx.Tx, tid uuid.UUID) (RuleContext, error) {
	fs, err := loadFlowSettings(ctx, tx, tid)
	if err != nil {
		return RuleContext{}, err
	}
	return s.ruleContextWith(ctx, tx, tid, fs)
}

// ruleContextWith is ruleContext with the settings already read (a step reads them once, audit A24).
func (s *Store) ruleContextWith(ctx context.Context, tx pgx.Tx, tid uuid.UUID, fs flowSettings) (RuleContext, error) {
	ready, err := whatsappReady(ctx, tx, tid, fs)
	if err != nil {
		return RuleContext{}, err
	}
	cases, err := s.returnCases(ctx, tx, tid)
	return RuleContext{WhatsAppReady: ready, ReturnCases: cases}, err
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
		if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM orders o WHERE `+where, args...).Scan(&page.Total); err != nil {
			return err
		}
		args = append(args, p.Limit, (p.Page-1)*p.Limit)
		rows, err := tx.Query(ctx, fmt.Sprintf(`SELECT %s FROM orders o WHERE %s ORDER BY created_at DESC, id LIMIT $%d OFFSET $%d`,
			orderColumns, where, len(args)-1, len(args)), args...)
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
		if err := loadChildren(ctx, tx, list); err != nil {
			return err
		}
		rc, err := s.ruleContext(ctx, tx, tid)
		if err != nil {
			return err
		}
		ids := make([]string, len(list))
		for i, o := range list {
			ids[i] = o.ID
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
			page.TabCounts[tab] = n
		}
		return counts.Err()
	})
	return page, err
}

// Get returns one order with everything the dashboard shows for it.
func (s *Store) Get(ctx context.Context, tid uuid.UUID, id string) (OrderView, error) {
	var v OrderView
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		o, err := loadOrder(ctx, tx, tid, id, false)
		if err != nil {
			return err
		}
		rc, err := s.ruleContext(ctx, tx, tid)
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

// GetInTx reads one order inside the caller's transaction (locked for the rest of it).
func (s *Store) GetInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, id string) (OrderView, error) {
	o, err := loadOrder(ctx, tx, tid, id, true)
	if err != nil {
		return OrderView{}, err
	}
	rc, err := s.ruleContext(ctx, tx, tid)
	if err != nil {
		return OrderView{}, err
	}
	return viewOf(o, rc), nil
}

// Create validates and saves a new order: the order, its products, the first money line (a
// transfer that already arrived), the discount use and the creation line of its activity log.
func (s *Store) Create(ctx context.Context, tid uuid.UUID, req CreateRequest, actor string) (OrderView, error) {
	var v OrderView
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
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
	timeout, err := transferTimeout(ctx, tx, tid)
	if err != nil {
		return OrderView{}, err
	}
	o := req.newOrder(codeDiscount, now.Add(timeout).UTC().Format(time.RFC3339))
	if o.OrderNumber, err = nextOrderNumber(ctx, tx, tid); err != nil {
		return OrderView{}, err
	}
	o.Date = now.In(s.loc).Format("2006/01/02 15:04")
	if err := fillCustomerRecord(ctx, tx, tid, &o); err != nil {
		return OrderView{}, err
	}
	if err := saveOrderCustomer(ctx, tx, tid, o); err != nil {
		return OrderView{}, err
	}
	rc, err := s.ruleContext(ctx, tx, tid)
	if err != nil {
		return OrderView{}, err
	}
	o, d := derive(o, rc)
	if o.ID, err = insertOrder(ctx, tx, tid, o, d); err != nil {
		return OrderView{}, err
	}
	if err := replaceItems(ctx, tx, tid, o.ID, o.Items); err != nil {
		return OrderView{}, err
	}
	if err := appendLedger(ctx, tx, tid, o.ID, o.Ledger, now); err != nil {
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
	st, err := s.beginStep(ctx, tx, tid, o.ID, Actor{Name: actor})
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

// transferTimeout is how long a wallet transfer may take (Settings > orders and payment).
func transferTimeout(ctx context.Context, tx pgx.Tx, tid uuid.UUID) (time.Duration, error) {
	var minutes int
	err := tx.QueryRow(ctx, `SELECT COALESCE((order_flow->>'transferTimeoutMinutes')::int, 10)
		FROM store_settings WHERE tenant_id = $1`, tid).Scan(&minutes)
	if errors.Is(err, pgx.ErrNoRows) {
		return 10 * time.Minute, nil
	}
	return time.Duration(minutes) * time.Minute, err
}

// nextOrderNumber continues the store's numbering (OR-10401, OR-10402, ...; see numbering in docs).
// The count lives in op_counters (kind "OR") and only goes up, so the number of a deleted order is
// never given again: before, it was the highest existing number + 1, and a refusal case kept
// pointing at a deleted order's number that a new order had taken (third live review, H-2). The
// counter starts from the store's highest order, and its row lock makes two orders created at the
// same moment get different numbers.
func nextOrderNumber(ctx context.Context, tx pgx.Tx, tid uuid.UUID) (string, error) {
	var n int64
	err := tx.QueryRow(ctx, `INSERT INTO op_counters (tenant_id, kind, last)
		VALUES ($1, 'OR', (SELECT COALESCE(MAX(substring(order_number FROM '[0-9]+$')::bigint), 10400) + 1 FROM orders WHERE tenant_id = $1))
		ON CONFLICT (tenant_id, kind) DO UPDATE SET last = GREATEST(op_counters.last + 1, EXCLUDED.last)
		RETURNING last`, tid).Scan(&n)
	return fmt.Sprintf("OR-%d", n), err
}

// fillCustomerRecord copies the customer's history (by phone) onto the new order, as the
// dashboard shows it in the customer accordion, with the delivery rate and tier of
// customer_rating (a new customer keeps 100 in deliverySuccessRate, shown as "عميل جديد").
func fillCustomerRecord(ctx context.Context, tx pgx.Tx, tid uuid.UUID, o *FullOrder) error {
	rating, err := customers.RatingOf(ctx, tx, tid, o.CustomerPhone)
	if err != nil {
		return err
	}
	o.DeliverySuccessRate, o.CustomerTier = rating.RateOr(100), rating.Tier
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
