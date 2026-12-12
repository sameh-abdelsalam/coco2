package billing

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
)

// LogAction records one thing that happened to a store in the platform log; a failed write is
// returned but never undoes the action itself.
func (s *Store) LogAction(ctx context.Context, tid uuid.UUID, action, detail, by string) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO platform_actions (tenant_id, action, detail, by_who) VALUES ($1, $2, $3, $4)`, tid, action, detail, by)
	return err
}

// StoreDetails is everything the platform panel shows for one store, for support (owner 2026-12-11).
type StoreDetails struct {
	ID        uuid.UUID  `json:"id"`
	Name      string     `json:"name"`
	Slug      string     `json:"slug"`
	Status    string     `json:"status"`
	State     string     `json:"state"` // open, paused, closed (db.StoreState)
	CreatedAt time.Time  `json:"createdAt"`
	PaidUntil *time.Time `json:"paidUntil"`
	BlockedAt *time.Time `json:"blockedAt"`
	Trial     bool       `json:"trial"`
	Domains   []string   `json:"domains"`
	Counts    struct {
		Orders    int `json:"orders"`
		Products  int `json:"products"`
		Customers int `json:"customers"`
	} `json:"counts"`
	Team     []TeamMember   `json:"team"`
	Devices  []Device       `json:"devices"`
	Payments []StorePayment `json:"payments"`
	Log      []ActionEntry  `json:"log"`
	// ServicesOff: the services the platform turned off for this store.
	ServicesOff []string `json:"servicesOff"`
}

type TeamMember struct {
	Name       string     `json:"name"`
	Phone      string     `json:"phone"`
	Email      string     `json:"email"`
	Role       string     `json:"role"`
	Active     bool       `json:"active"`
	CreatedAt  time.Time  `json:"createdAt"`
	SignedInAt *time.Time `json:"signedInAt"`
}

type Device struct {
	ID     string    `json:"id"`
	SeenAt time.Time `json:"seenAt"`
	Banned bool      `json:"banned"`
}

type StorePayment struct {
	ID        uuid.UUID  `json:"id"`
	Refunded  int        `json:"refunded"`
	Amount    int        `json:"amount"`
	Plan      string     `json:"plan"`
	Method    string     `json:"method"`
	Status    string     `json:"status"`
	Mobile    string     `json:"mobile"`
	CreatedAt time.Time  `json:"createdAt"`
	PaidAt    *time.Time `json:"paidAt"`
	Ref       string     `json:"ref"`
}

type ActionEntry struct {
	Action string    `json:"action"`
	Detail string    `json:"detail"`
	By     string    `json:"by"`
	At     time.Time `json:"at"`
}

// Details reads one store for the platform panel.
func (s *Store) Details(ctx context.Context, tid uuid.UUID) (StoreDetails, error) {
	d := StoreDetails{Domains: []string{}, Team: []TeamMember{}, Devices: []Device{}, Payments: []StorePayment{}, Log: []ActionEntry{}, ServicesOff: []string{}}
	err := s.platformTx(ctx, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `SELECT t.id, t.name, t.slug::text, t.status, `+db.StoreState+`, t.created_at, t.paid_until, t.blocked_at,
				NOT EXISTS (SELECT 1 FROM subscription_payments p WHERE p.tenant_id = t.id AND p.status = 'paid')
				AND COALESCE(t.paid_until <= t.created_at + INTERVAL '8 days', TRUE)
			FROM tenants t WHERE t.id = $1`, tid).Scan(&d.ID, &d.Name, &d.Slug, &d.Status, &d.State, &d.CreatedAt, &d.PaidUntil, &d.BlockedAt, &d.Trial)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNoStore
		}
		if err != nil {
			return err
		}
		rows, err := tx.Query(ctx, `SELECT u.name, COALESCE(u.phone, ''), COALESCE(u.email::text, ''), u.role, u.active, u.created_at, u.signed_in_at
			FROM users u WHERE u.tenant_id = $1 ORDER BY u.role = 'owner' DESC, u.created_at`, tid)
		if err != nil {
			return err
		}
		if d.Team, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (TeamMember, error) {
			var m TeamMember
			return m, r.Scan(&m.Name, &m.Phone, &m.Email, &m.Role, &m.Active, &m.CreatedAt, &m.SignedInAt)
		}); err != nil {
			return err
		}
		rows, err = tx.Query(ctx, `SELECT p.amount_piasters / 100, COALESCE(p.plan, ''), COALESCE(p.method, ''), p.status, COALESCE(p.mobile, ''),
				p.created_at, p.paid_at, COALESCE(p.easykash_ref, ''), p.id, p.refunded_piasters / 100
			FROM subscription_payments p WHERE p.tenant_id = $1 ORDER BY p.created_at DESC LIMIT 100`, tid)
		if err != nil {
			return err
		}
		d.Payments, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (StorePayment, error) {
			var p StorePayment
			return p, r.Scan(&p.Amount, &p.Plan, &p.Method, &p.Status, &p.Mobile, &p.CreatedAt, &p.PaidAt, &p.Ref, &p.ID, &p.Refunded)
		})
		return err
	})
	if err != nil {
		return d, err
	}
	// Platform tables (no tenant rows security).
	rows, err := s.pool.Query(ctx, `SELECT d.device_id, d.seen_at, EXISTS (SELECT 1 FROM platform_bans b WHERE b.kind = 'device' AND b.value = d.device_id)
		FROM tenant_devices d WHERE d.tenant_id = $1 ORDER BY d.seen_at DESC LIMIT 100`, tid)
	if err != nil {
		return d, err
	}
	if d.Devices, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (Device, error) {
		var x Device
		return x, r.Scan(&x.ID, &x.SeenAt, &x.Banned)
	}); err != nil {
		return d, err
	}
	rows, err = s.pool.Query(ctx, `SELECT service FROM store_services_off WHERE tenant_id = $1 ORDER BY service`, tid)
	if err != nil {
		return d, err
	}
	if d.ServicesOff, err = pgx.CollectRows(rows, pgx.RowTo[string]); err != nil {
		return d, err
	}
	rows, err = s.pool.Query(ctx, `SELECT action, detail, by_who, created_at FROM platform_actions WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 200`, tid)
	if err != nil {
		return d, err
	}
	if d.Log, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (ActionEntry, error) {
		var a ActionEntry
		return a, r.Scan(&a.Action, &a.Detail, &a.By, &a.At)
	}); err != nil {
		return d, err
	}
	// The store's own records: counts and domains, in its tenant transaction.
	err = db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `SELECT (SELECT COUNT(*) FROM orders WHERE tenant_id = $1), (SELECT COUNT(*) FROM products WHERE tenant_id = $1),
			(SELECT COUNT(*) FROM customers WHERE tenant_id = $1)`, tid).Scan(&d.Counts.Orders, &d.Counts.Products, &d.Counts.Customers); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, `SELECT domain FROM store_domains WHERE tenant_id = $1 ORDER BY domain`, tid)
		if err != nil {
			return err
		}
		if d.Domains, err = pgx.CollectRows(rows, pgx.RowTo[string]); err != nil {
			return err
		}
		return nil
	})
	if err != nil {
		return d, err
	}
	// Empty lists answer [], never null, so the panel can map over them as they are.
	if d.Team == nil {
		d.Team = []TeamMember{}
	}
	if d.Payments == nil {
		d.Payments = []StorePayment{}
	}
	if d.Devices == nil {
		d.Devices = []Device{}
	}
	if d.ServicesOff == nil {
		d.ServicesOff = []string{}
	}
	if d.Log == nil {
		d.Log = []ActionEntry{}
	}
	if d.Domains == nil {
		d.Domains = []string{}
	}
	return d, nil
}
