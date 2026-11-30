package customers

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"koko/services/api/internal/db"
)

// PGStore keeps customers in PostgreSQL inside the tenant's transaction.
type PGStore struct {
	pool *pgxpool.Pool
}

// NewPGStore returns the PostgreSQL customers store.
func NewPGStore(pool *pgxpool.Pool) *PGStore {
	return &PGStore{pool: pool}
}

const columns = `id, name, phone, alt_phone, has_whatsapp, governorate, address,
	delivered_orders, refused_orders, returned_orders, open_orders, notes, number, blocked, blocked_reason`

// scanWithTotals reads a list row: the customer and the totals of their orders.
func scanWithTotals(row pgx.Row) (Customer, error) {
	var c Customer
	var r Rating
	err := row.Scan(&c.ID, &c.Name, &c.Phone, &c.AltPhone, &c.HasWhatsApp, &c.Governorate, &c.Address,
		&c.DeliveredOrders, &c.RefusedOrders, &c.ReturnedOrders, &c.OpenOrders, &c.Notes, &c.Number, &c.Blocked, &c.BlockedReason,
		&c.OrdersCount, &c.TotalSpent, &c.LastOrderDate, &r.Delivered, &r.Refused, &r.Returned, &r.Refused30d, &r.Rate, &r.ReturnRate, &r.Tier)
	c.Rating = &r
	return c, err
}

// scanRated reads a customer with its rating.
func scanRated(row pgx.Row) (Customer, error) {
	var c Customer
	var r Rating
	err := row.Scan(&c.ID, &c.Name, &c.Phone, &c.AltPhone, &c.HasWhatsApp, &c.Governorate, &c.Address,
		&c.DeliveredOrders, &c.RefusedOrders, &c.ReturnedOrders, &c.OpenOrders, &c.Notes, &c.Number, &c.Blocked, &c.BlockedReason,
		&r.Delivered, &r.Refused, &r.Returned, &r.Refused30d, &r.Rate, &r.ReturnRate, &r.Tier)
	c.Rating = &r
	return c, err
}

func scan(row pgx.Row) (Customer, error) {
	var c Customer
	err := row.Scan(&c.ID, &c.Name, &c.Phone, &c.AltPhone, &c.HasWhatsApp, &c.Governorate, &c.Address,
		&c.DeliveredOrders, &c.RefusedOrders, &c.ReturnedOrders, &c.OpenOrders, &c.Notes, &c.Number, &c.Blocked, &c.BlockedReason)
	return c, err
}

func (s *PGStore) Get(ctx context.Context, tid uuid.UUID, id string) (Customer, error) {
	var c Customer
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var err error
		c, err = scanRated(tx.QueryRow(ctx, `SELECT `+columns+`, `+RatingColumns+` FROM customers c `+RatingSQL+` WHERE c.tenant_id = $1 AND c.id = koko_uuid($2)`, tid, id))
		return err
	})
	return c, mapErr(err)
}

// List returns one page of customers matching the filters, newest first, with the totals of
// their orders, the tab counters and the governorates.
func (s *PGStore) List(ctx context.Context, tid uuid.UUID, p ListParams) (Page, error) {
	page := Page{Customers: []Customer{}, TabCounts: map[string]int{}, Governorates: []string{}}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		where, args := p.whereClause()
		args[0] = tid
		// Tabs filter on the tier kept on the row; the full rating and the order totals are computed
		// only for the page's rows after they are picked (load test 2026-11-30: rating every customer
		// of a big store before the page was cut took 17.8 s).
		if t := tabSQL(p.Tab); t != "" {
			where += " AND " + t
		}
		if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM customers c WHERE `+where, args...).Scan(&page.Total); err != nil {
			return err
		}
		args = append(args, p.Limit, (p.Page-1)*p.Limit)
		rows, err := tx.Query(ctx, fmt.Sprintf(`WITH picked AS (
				SELECT c.id, c.created_at FROM customers c WHERE %s ORDER BY c.created_at DESC, c.id LIMIT $%d OFFSET $%d
			)
			SELECT %s, COALESCE(s.n, 0), COALESCE(s.total, 0)::bigint, COALESCE(s.last, ''), %s
			FROM picked JOIN customers c ON c.id = picked.id %s LEFT JOIN LATERAL (
				SELECT COUNT(*) AS n, SUM(o.total_piasters) AS total, (array_agg(o.order_date ORDER BY o.created_at DESC))[1] AS last
				FROM orders o WHERE o.tenant_id = c.tenant_id
				  AND regexp_replace(o.customer_phone, '[^0-9]', '', 'g') = regexp_replace(c.phone, '[^0-9]', '', 'g')
			) s ON true
			ORDER BY picked.created_at DESC, picked.id`, where, len(args)-1, len(args), prefixed(columns), RatingColumns, RatingSQL), args...)
		if err != nil {
			return err
		}
		for rows.Next() {
			c, err := scanWithTotals(rows)
			if err != nil {
				rows.Close()
				return err
			}
			page.Customers = append(page.Customers, c)
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}
		// Tab counters over all of the store's customers, like the orders tabs (the stored tier makes
		// them an index count, so they need no cache; audit A42).
		byTier, err := countTiers(ctx, tx, tid)
		if err != nil {
			return err
		}
		all := byTier[""]
		page.TabCounts = map[string]int{"all": all}
		for tab, tier := range tierTabs {
			page.TabCounts[tab] = byTier[tier]
		}
		govs, err := tx.Query(ctx, `SELECT DISTINCT governorate FROM customers WHERE tenant_id = $1 AND governorate <> '' ORDER BY 1`, tid)
		if err != nil {
			return err
		}
		defer govs.Close()
		for govs.Next() {
			var g string
			if err := govs.Scan(&g); err != nil {
				return err
			}
			page.Governorates = append(page.Governorates, g)
		}
		return govs.Err()
	})
	return page, err
}

func (s *PGStore) Create(ctx context.Context, tid uuid.UUID, c Customer) (Customer, error) {
	c.Phone = NormalizePhone(c.Phone)
	c.AltPhone = NormalizePhone(c.AltPhone)
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var err error
		c, err = scan(tx.QueryRow(ctx,
			`INSERT INTO customers (tenant_id, name, phone, alt_phone, has_whatsapp, governorate, address,
			   delivered_orders, refused_orders, returned_orders, open_orders, notes, blocked, blocked_reason)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING `+columns,
			tid, c.Name, c.Phone, c.AltPhone, c.HasWhatsApp, c.Governorate, c.Address,
			c.DeliveredOrders, c.RefusedOrders, c.ReturnedOrders, c.OpenOrders, c.Notes, c.Blocked, blockReason(c)))
		return err
	})
	return c, mapErr(err)
}

// Update changes the contact details and the block; the order counters move with the orders, never from the form.
func (s *PGStore) Update(ctx context.Context, tid uuid.UUID, id string, c Customer) (Customer, error) {
	c.Phone = NormalizePhone(c.Phone)
	c.AltPhone = NormalizePhone(c.AltPhone)
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var err error
		c, err = scan(tx.QueryRow(ctx,
			`UPDATE customers SET name = $3, phone = $4, alt_phone = $5, has_whatsapp = $6,
			   governorate = $7, address = $8, notes = $9, blocked = $10, blocked_reason = $11
			 WHERE tenant_id = $1 AND id = koko_uuid($2) RETURNING `+columns,
			tid, id, c.Name, c.Phone, c.AltPhone, c.HasWhatsApp, c.Governorate, c.Address, c.Notes, c.Blocked, blockReason(c)))
		return err
	})
	return c, mapErr(err)
}

// blockReason keeps a reason only while the number is blocked.
func blockReason(c Customer) string {
	if !c.Blocked {
		return ""
	}
	return c.BlockedReason
}

func (s *PGStore) Delete(ctx context.Context, tid uuid.UUID, id string) error {
	return mapErr(db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `DELETE FROM customers WHERE tenant_id = $1 AND id = koko_uuid($2)`, tid, id)
		if err == nil && tag.RowsAffected() == 0 {
			return pgx.ErrNoRows
		}
		return err
	}))
}

func (s *PGStore) FindByPhone(ctx context.Context, tid uuid.UUID, phone string) (Customer, bool) {
	var c Customer
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var err error
		c, err = scan(tx.QueryRow(ctx, `SELECT `+columns+` FROM customers WHERE tenant_id = $1 AND phone = $2`,
			tid, NormalizePhone(phone)))
		return err
	})
	return c, err == nil
}

// RecordOutcome adds one finished order to the customer's delivery record.
func (s *PGStore) RecordOutcome(ctx context.Context, tid uuid.UUID, phone, outcome string) error {
	column := map[string]string{
		"delivered": "delivered_orders",
		"refused":   "refused_orders",
		"returned":  "returned_orders",
	}[outcome]
	if column == "" {
		return nil
	}
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx,
			`UPDATE customers SET `+column+` = `+column+` + 1 WHERE tenant_id = $1 AND phone = $2`,
			tid, NormalizePhone(phone))
		return err
	})
}

func mapErr(err error) error {
	var pgErr *pgconn.PgError
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return ErrNotFound
	case errors.As(err, &pgErr) && pgErr.Code == "23505":
		return ErrPhoneExists
	}
	return err
}

// countTiers counts the store's customers per tier, from the tier kept on the row (migration
// 0047, an index scan); the key "" holds the total.
func countTiers(ctx context.Context, tx pgx.Tx, tid uuid.UUID) (map[string]int, error) {
	rows, err := tx.Query(ctx, `SELECT tier, COUNT(*) FROM customers WHERE tenant_id = $1 GROUP BY 1`, tid)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]int{}
	for rows.Next() {
		var tier string
		var n int
		if err := rows.Scan(&tier, &n); err != nil {
			return nil, err
		}
		out[tier] = n
		out[""] += n
	}
	return out, rows.Err()
}

// prefixed puts "c." before each column of a list, for queries that join other tables.
func prefixed(cols string) string {
	parts := strings.Split(cols, ",")
	for i, p := range parts {
		parts[i] = "c." + strings.TrimSpace(p)
	}
	return strings.Join(parts, ", ")
}
