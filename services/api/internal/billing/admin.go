package billing

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
	"coco/services/api/internal/notify"
	"coco/services/api/internal/platform/money"
)

// Platform admin panel reads (owner 2026-12-07): every store, its owner and its subscription
// payments. Only the platform routes (internal/platformadmin) call these.

// PageSize is the panel's list page.
const PageSize = 30

// likePattern is a contains-search pattern with the search text taken literally: a typed
// % or _ must not turn into a wildcard that matches every store.
func likePattern(q string) string {
	r := strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)
	return "%" + r.Replace(q) + "%"
}

// platformTx reads across every store: it turns on the platform_read policies (migration 0071)
// for its own transaction only.
func (s *Store) platformTx(ctx context.Context, fn func(pgx.Tx) error) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, "SELECT set_config('app.platform_read', 'on', true)"); err != nil {
		return err
	}
	if err := fn(tx); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// StoreRow is one store in the panel.
type StoreRow struct {
	ID         uuid.UUID       `json:"id"`
	Name       string          `json:"name"`
	Slug       string          `json:"slug"`
	Status     string          `json:"status"` // active, maintenance, suspended
	OwnerName  string          `json:"ownerName"`
	OwnerEmail string          `json:"ownerEmail"`
	CreatedAt  time.Time       `json:"createdAt"`
	PaidUntil  *time.Time      `json:"paidUntil"`
	Subscribed bool            `json:"subscribed"`
	LastPaidAt *time.Time      `json:"lastPaidAt"`
	LastAmount *money.Piasters `json:"lastAmount"`
	LastMethod string          `json:"lastMethod"`
	LastPlan   string          `json:"lastPlan"`   // the plan of the last paid payment: 3m, 6m, 9m
	PeriodKind string          `json:"periodKind"` // trial, paid or manual (tenants.period_kind)
}

// storeFilters are the panel's store tabs.
var storeFilters = map[string]string{
	"all":       "TRUE",
	"paid":      "t.paid_until > NOW() AND t.period_kind <> 'trial'",
	"trial":     "t.paid_until > NOW() AND t.period_kind = 'trial'",
	"unpaid":    "(t.paid_until IS NULL OR t.paid_until <= NOW())",
	"suspended": "t.status = 'suspended'",
}

// Stores lists stores newest first, one page of a tab, searched by store name, link or owner email.
func (s *Store) Stores(ctx context.Context, tab, q string, page int) ([]StoreRow, int, error) {
	filter, ok := storeFilters[tab]
	if !ok {
		filter = "TRUE"
	}
	out := []StoreRow{}
	total := 0
	err := s.platformTx(ctx, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT t.id, t.name, t.slug::text, t.status, t.created_at, t.paid_until,
				COALESCE(o.name, ''), COALESCE(o.email::text, ''), p.paid_at, p.amount_piasters, COALESCE(p.method, ''), COALESCE(p.plan, ''), t.period_kind, COUNT(*) OVER ()
			FROM tenants t
			LEFT JOIN LATERAL (SELECT name, email FROM users WHERE tenant_id = t.id AND role = 'owner' ORDER BY created_at LIMIT 1) o ON TRUE
			LEFT JOIN LATERAL (SELECT paid_at, amount_piasters, method, plan FROM subscription_payments
				WHERE tenant_id = t.id AND status = 'paid' ORDER BY paid_at DESC LIMIT 1) p ON TRUE
			WHERE `+filter+` AND ($1 = '' OR t.name ILIKE $4 ESCAPE '\' OR t.slug::text ILIKE $4 ESCAPE '\' OR o.email::text ILIKE $4 ESCAPE '\')
			ORDER BY t.created_at DESC LIMIT $2 OFFSET $3`, q, PageSize, (page-1)*PageSize, likePattern(q))
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var r StoreRow
			if err := rows.Scan(&r.ID, &r.Name, &r.Slug, &r.Status, &r.CreatedAt, &r.PaidUntil, &r.OwnerName, &r.OwnerEmail,
				&r.LastPaidAt, &r.LastAmount, &r.LastMethod, &r.LastPlan, &r.PeriodKind, &total); err != nil {
				return err
			}
			r.Subscribed = r.PaidUntil != nil && r.PaidUntil.After(time.Now())
			out = append(out, r)
		}
		return rows.Err()
	})
	return out, total, err
}

// StoreCounts are the numbers on the store tabs.
func (s *Store) StoreCounts(ctx context.Context) (map[string]int, error) {
	var all, paid, trial, suspended int
	err := s.pool.QueryRow(ctx, `SELECT COUNT(*), COUNT(*) FILTER (WHERE `+storeFilters["paid"]+`), COUNT(*) FILTER (WHERE `+storeFilters["trial"]+`),
			COUNT(*) FILTER (WHERE `+storeFilters["suspended"]+`)
		FROM tenants t`).Scan(&all, &paid, &trial, &suspended)
	return map[string]int{"all": all, "paid": paid, "trial": trial, "unpaid": all - paid - trial, "suspended": suspended}, err
}

var ErrNoStore = errors.New("billing: no such store")

// ErrStoreBlocked: a blocked store only opens through Unblock, which also lifts its bans.
var ErrStoreBlocked = errors.New("billing: store is blocked")

// SetStoreStatus stops (suspended) or restarts (active) a store; a stopped store's team cannot
// sign in and its shop stops answering. A blocked store is refused here: restarting it this way
// would leave its bans and blocked_at behind and could make it deletable at once. The subscription is
// not touched by a stop (owner, 2026-12-14); one that ended meanwhile counts from the restart, so the
// store asks for the payment and is never closed or deleted at once.
func (s *Store) SetStoreStatus(ctx context.Context, tid uuid.UUID, status string) error {
	if status != "active" && status != "suspended" {
		return ErrNoStore
	}
	tag, err := s.pool.Exec(ctx, `UPDATE tenants SET status = $2::text,
		paid_until = CASE WHEN $2::text = 'active' AND status = 'suspended' THEN GREATEST(paid_until, NOW()) ELSE paid_until END
		WHERE id = $1 AND status <> 'blocked'`, tid, status)
	if err == nil && tag.RowsAffected() == 0 {
		var current string
		if qerr := s.pool.QueryRow(ctx, `SELECT status FROM tenants WHERE id = $1`, tid).Scan(&current); qerr == nil && current == "blocked" {
			return ErrStoreBlocked
		}
		return ErrNoStore
	}
	if err == nil {
		// Open dashboards of a stopped store close their live stream (it is refused from then on).
		events.Publish(tid, events.StoreStatus, nil)
	}
	return err
}

// Activate gives a store one plan's months (paid plus gift) from the later of now and its current end,
// from the platform panel (owner 2026-12-11: a payment taken outside EasyKash, or a gift).
func (s *Store) Activate(ctx context.Context, tid uuid.UUID, planID string) (*time.Time, error) {
	p, ok := planByID(planID)
	if !ok {
		return nil, errNoPlan
	}
	// The months and their record land together: if the record failed after the months were
	// granted, the panel would show an error and a retry would grant the months twice.
	var until *time.Time
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		from, err := periodStart(ctx, tx, tid)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNoStore
		}
		if err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `UPDATE tenants SET paid_until = $3::timestamptz + make_interval(months => $2), period_kind = 'manual'
			WHERE id = $1 RETURNING paid_until`, tid, p.Paid+p.Gift, from).Scan(&until); err != nil {
			return err
		}
		// Recorded as a paid subscription of 0 ج.م (method platform), so the store is no longer in its
		// free week anywhere (the bar, the free-week messages) and the activation shows in its payments.
		_, err = tx.Exec(ctx, `INSERT INTO subscription_payments (tenant_id, amount_piasters, method, status, paid_at, plan, months, period_from, period_to)
			VALUES ($1, 0, 'platform', 'paid', NOW(), $2, $3, $4, $5)`, tid, p.ID, p.Paid+p.Gift, from, until)
		if err != nil {
			return err
		}
		return notify.ClearKindInTx(ctx, tx, tid, notify.KindBilling)
	})
	if err != nil {
		return nil, err
	}
	if err == nil {
		events.Publish(tid, "subscription.changed", nil)
	}
	return until, err
}

// PaymentRow is one subscription payment attempt.
type PaymentRow struct {
	ID          uuid.UUID      `json:"id"`
	StoreID     uuid.UUID      `json:"storeId"`
	StoreName   string         `json:"storeName"`
	Amount      money.Piasters `json:"amount"`
	Status      string         `json:"status"` // manual (turned on by the platform, never paid), paid, pending (still payable), abandoned
	Method      string         `json:"method"`
	EasyKashRef string         `json:"easykashRef"`
	CreatedAt   time.Time      `json:"createdAt"`
	PaidAt      *time.Time     `json:"paidAt"`
}

var paymentFilters = map[string]string{
	"all":  "TRUE",
	"paid": "p.status = 'paid' AND p.method <> 'platform'",
	// A plan the platform turned on by hand: kept apart, it was never paid (owner 2026-12-14).
	"manual":    "p.method = 'platform'",
	"pending":   openSQL("p."),
	"abandoned": "p.status = 'pending' AND NOT (" + openSQL("p.") + ")",
}

// Payments lists payment attempts newest first, one page of a tab, searched by store name or link.
func (s *Store) Payments(ctx context.Context, tab, q string, page int) ([]PaymentRow, int, error) {
	filter, ok := paymentFilters[tab]
	if !ok {
		filter = "TRUE"
	}
	out := []PaymentRow{}
	total := 0
	err := s.platformTx(ctx, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT p.id, p.tenant_id, t.name, p.amount_piasters,
				CASE WHEN p.method = 'platform' THEN 'manual' WHEN p.status = 'paid' THEN 'paid' WHEN `+openSQL("p.")+` THEN 'pending' ELSE 'abandoned' END,
				p.method, p.easykash_ref, p.created_at, p.paid_at, COUNT(*) OVER ()
			FROM subscription_payments p JOIN tenants t ON t.id = p.tenant_id
			WHERE `+filter+` AND ($1 = '' OR t.name ILIKE $4 ESCAPE '\' OR t.slug::text ILIKE $4 ESCAPE '\')
			ORDER BY p.created_at DESC LIMIT $2 OFFSET $3`, q, PageSize, (page-1)*PageSize, likePattern(q))
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var r PaymentRow
			if err := rows.Scan(&r.ID, &r.StoreID, &r.StoreName, &r.Amount, &r.Status, &r.Method, &r.EasyKashRef, &r.CreatedAt, &r.PaidAt, &total); err != nil {
				return err
			}
			out = append(out, r)
		}
		return rows.Err()
	})
	return out, total, err
}

// PaymentCounts are the numbers on the payment tabs.
func (s *Store) PaymentCounts(ctx context.Context) (map[string]int, error) {
	var all, paid, pending, manual int
	err := s.platformTx(ctx, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT COUNT(*), COUNT(*) FILTER (WHERE status = 'paid' AND method <> 'platform'),
			COUNT(*) FILTER (WHERE `+openSQL("")+`), COUNT(*) FILTER (WHERE method = 'platform')
			FROM subscription_payments`).Scan(&all, &paid, &pending, &manual)
	})
	return map[string]int{"all": all, "paid": paid, "pending": pending, "manual": manual, "abandoned": all - paid - pending - manual}, err
}

// Overview is the panel's first page.
type Overview struct {
	Stores        int            `json:"stores"`
	Subscribed    int            `json:"subscribed"` // paid or activated by hand, never a free trial
	Trials        int            `json:"trials"`
	Suspended     int            `json:"suspended"`
	NewThisMonth  int            `json:"newThisMonth"`
	EndingIn30    int            `json:"endingIn30"`
	PaidThisMonth money.Piasters `json:"paidThisMonth"`
	PaidThisYear  money.Piasters `json:"paidThisYear"`
	PaidTotal     money.Piasters `json:"paidTotal"`
	Pending       int            `json:"pending"`
	Price         int            `json:"price"`
}

// Cairo month and year starts, as SQL.
const (
	monthStart = "date_trunc('month', NOW() AT TIME ZONE 'Africa/Cairo') AT TIME ZONE 'Africa/Cairo'"
	yearStart  = "date_trunc('year', NOW() AT TIME ZONE 'Africa/Cairo') AT TIME ZONE 'Africa/Cairo'"
)

// Overview counts stores and sums paid subscriptions.
func (s *Store) Overview(ctx context.Context) (Overview, error) {
	var o Overview
	err := s.platformTx(ctx, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `SELECT COUNT(*), COUNT(*) FILTER (WHERE `+storeFilters["paid"]+`), COUNT(*) FILTER (WHERE `+storeFilters["trial"]+`),
				COUNT(*) FILTER (WHERE `+storeFilters["suspended"]+`), COUNT(*) FILTER (WHERE t.created_at >= `+monthStart+`),
				COUNT(*) FILTER (WHERE `+storeFilters["paid"]+` AND t.paid_until <= NOW() + INTERVAL '30 days')
			FROM tenants t`).Scan(&o.Stores, &o.Subscribed, &o.Trials, &o.Suspended, &o.NewThisMonth, &o.EndingIn30)
		if err != nil {
			return err
		}
		return tx.QueryRow(ctx, `SELECT
				COALESCE(SUM(amount_piasters - refunded_piasters) FILTER (WHERE status = 'paid' AND paid_at >= `+monthStart+`), 0)::bigint,
				COALESCE(SUM(amount_piasters - refunded_piasters) FILTER (WHERE status = 'paid' AND paid_at >= `+yearStart+`), 0)::bigint,
				COALESCE(SUM(amount_piasters - refunded_piasters) FILTER (WHERE status = 'paid'), 0)::bigint,
				COUNT(*) FILTER (WHERE `+openSQL("")+`)
			FROM subscription_payments`).Scan(&o.PaidThisMonth, &o.PaidThisYear, &o.PaidTotal, &o.Pending)
	})
	if err != nil {
		return o, err
	}
	o.Price, err = s.Price(ctx)
	return o, err
}

// Block closes a store for good (owner 2026-12-11): no payment opens it, its shop is gone, it is
// deleted 30 days later (purge.go), and its owner's phone and email and its devices cannot open a new store.
func (s *Store) Block(ctx context.Context, tid uuid.UUID) error {
	err := s.platformTx(ctx, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `UPDATE tenants SET status = 'blocked', blocked_at = COALESCE(blocked_at, NOW()) WHERE id = $1`, tid)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return ErrNoStore
		}
		_, err = tx.Exec(ctx, `INSERT INTO platform_bans (kind, value, tenant_id)
			SELECT 'phone', u.phone, $1 FROM users u WHERE u.tenant_id = $1 AND u.role = 'owner' AND u.phone IS NOT NULL
			UNION SELECT 'email', lower(u.email::text), $1 FROM users u WHERE u.tenant_id = $1 AND u.role = 'owner' AND u.email IS NOT NULL
			UNION SELECT 'device', d.device_id, $1 FROM tenant_devices d WHERE d.tenant_id = $1
			ON CONFLICT DO NOTHING`, tid)
		return err
	})
	if err == nil {
		events.Publish(tid, events.StoreStatus, nil) // open dashboards close their live stream
	}
	return err
}

// Unblock opens a blocked store again (its subscription decides the rest) and lifts its bans. An
// ended subscription counts from now, so the store is stopped, not closed or deleted at once.
func (s *Store) Unblock(ctx context.Context, tid uuid.UUID) error {
	err := s.platformTx(ctx, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `UPDATE tenants SET status = 'active', blocked_at = NULL, paid_until = GREATEST(paid_until, NOW()) WHERE id = $1 AND status = 'blocked'`, tid)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return ErrNoStore
		}
		_, err = tx.Exec(ctx, `DELETE FROM platform_bans WHERE tenant_id = $1`, tid)
		return err
	})
	if err == nil {
		events.Publish(tid, events.StoreStatus, nil)
	}
	return err
}

// ErrPlanRunning: a trial would cut a paid or hand-activated period that is still running.
var ErrPlanRunning = errors.New("billing: a plan is still running")

// GiveTrial puts a store on a free trial of the given length from now (owner 2026-12-14: days, or
// minutes to try it): its end moves there and every screen shows the free trial. Refused while a
// paid or hand-activated period runs (it would cut it) and for a blocked store.
func (s *Store) GiveTrial(ctx context.Context, tid uuid.UUID, length time.Duration) (*time.Time, error) {
	if length <= 0 || length > 90*24*time.Hour {
		return nil, ErrPlanRunning
	}
	var until *time.Time
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var kind, status string
		var end *time.Time
		err := tx.QueryRow(ctx, `SELECT period_kind, status, paid_until FROM tenants WHERE id = $1 FOR UPDATE`, tid).Scan(&kind, &status, &end)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNoStore
		}
		if err != nil {
			return err
		}
		if status == "blocked" {
			return ErrStoreBlocked
		}
		if kind != "trial" && end != nil && end.After(time.Now()) {
			return ErrPlanRunning
		}
		if err := tx.QueryRow(ctx, `UPDATE tenants SET paid_until = NOW() + make_interval(secs => $2), period_kind = 'trial'
			WHERE id = $1 RETURNING paid_until`, tid, length.Seconds()).Scan(&until); err != nil {
			return err
		}
		return notify.ClearKindInTx(ctx, tx, tid, notify.KindBilling)
	})
	if err != nil {
		return nil, err
	}
	events.Publish(tid, "subscription.changed", nil)
	return until, nil
}
