package customers

import (
	"context"
	"errors"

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
func NewPGStore(pool *pgxpool.Pool) *PGStore { return &PGStore{pool: pool} }

const columns = `id, name, phone, alt_phone, has_whatsapp, governorate, address,
	delivered_orders, refused_orders, returned_orders, open_orders, notes, number, blocked, blocked_reason`

// scanWithTotals reads a list row: the customer and the totals of their orders.
func scanWithTotals(row pgx.Row) (Customer, error) {
	var c Customer
	err := row.Scan(&c.ID, &c.Name, &c.Phone, &c.AltPhone, &c.HasWhatsApp, &c.Governorate, &c.Address,
		&c.DeliveredOrders, &c.RefusedOrders, &c.ReturnedOrders, &c.OpenOrders, &c.Notes, &c.Number, &c.Blocked, &c.BlockedReason,
		&c.OrdersCount, &c.TotalSpent, &c.LastOrderDate)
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
		c, err = scan(tx.QueryRow(ctx, `SELECT `+columns+` FROM customers WHERE tenant_id = $1 AND id::text = $2`, tid, id))
		return err
	})
	return c, mapErr(err)
}

func (s *PGStore) List(ctx context.Context, tid uuid.UUID) ([]Customer, error) {
	out := []Customer{}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT `+columns+`, COALESCE(s.n, 0), COALESCE(s.total, 0)::bigint, COALESCE(s.last, '')
			FROM customers c LEFT JOIN LATERAL (
				SELECT COUNT(*) AS n, SUM(o.total_piasters) AS total, (array_agg(o.order_date ORDER BY o.created_at DESC))[1] AS last
				FROM orders o WHERE o.tenant_id = c.tenant_id
				  AND regexp_replace(o.customer_phone, '[^0-9]', '', 'g') = regexp_replace(c.phone, '[^0-9]', '', 'g')
			) s ON true
			WHERE c.tenant_id = $1 ORDER BY c.created_at DESC`, tid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			c, err := scanWithTotals(rows)
			if err != nil {
				return err
			}
			out = append(out, c)
		}
		return rows.Err()
	})
	return out, err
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
			 WHERE tenant_id = $1 AND id::text = $2 RETURNING `+columns,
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
		tag, err := tx.Exec(ctx, `DELETE FROM customers WHERE tenant_id = $1 AND id::text = $2`, tid, id)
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
