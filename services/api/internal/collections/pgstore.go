package collections

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"koko/services/api/internal/db"
	"koko/services/api/internal/numbers"
	"koko/services/api/internal/orders"
	"koko/services/api/internal/platform/money"
)

var ErrNotFound = errors.New("سجل التحصيل غير موجود.")

type OrderRemitter interface {
	RecordRemittance(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID string, amount, fee money.Piasters, reference string, actor orders.Actor) error
}

type PGStore struct {
	pool   *pgxpool.Pool
	orders OrderRemitter
}

func NewPGStore(pool *pgxpool.Pool, orders OrderRemitter) *PGStore {
	return &PGStore{pool: pool, orders: orders}
}

func (s *PGStore) List(ctx context.Context, tid uuid.UUID, status string) ([]CollectionItem, error) {
	var out []CollectionItem
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		q := `SELECT id::text, COALESCE(order_id::text, ''), order_number, customer_name, holder, holder_type,
		      amount_piasters, fees_piasters, status, collected_at, remitted_at, remittance_ref, short_amount_piasters, remittance_number
		      FROM collections WHERE tenant_id = $1`
		args := []any{tid}
		if status != "" && status != "all" {
			q += ` AND status = $2`
			args = append(args, status)
		}
		q += ` ORDER BY created_at DESC`
		rows, err := tx.Query(ctx, q, args...)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var c CollectionItem
			if err := rows.Scan(&c.ID, &c.OrderID, &c.OrderNumber, &c.CustomerName, &c.Holder, &c.HolderType,
				&c.Amount, &c.Fees, &c.Status, &c.CollectedAt, &c.RemittedAt, &c.RemittanceRef, &c.ShortAmount, &c.RemittanceNumber); err != nil {
				return err
			}
			out = append(out, c)
		}
		return rows.Err()
	})
	return out, err
}

func (s *PGStore) Remit(ctx context.Context, tid uuid.UUID, ids []string, arrived, fees money.Piasters, ref string, actor orders.Actor) error {
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		return s.RemitTx(ctx, tx, tid, ids, arrived, fees, ref, actor)
	})
}

// RemitOrderTx records a remittance for one order inside the caller's transaction: the order's
// open collection lines, its money record and its receivable at the company. A company statement
// uses it, so a statement and the remittance window are one path (audit A51). An order with no
// open line is left as it is.
func (s *PGStore) RemitOrderTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID string, arrived, fees money.Piasters, ref string, actor orders.Actor) error {
	rows, err := tx.Query(ctx, `SELECT id::text FROM collections WHERE tenant_id = $1 AND order_id = $2::uuid AND status IN ('out_for_delivery', 'held')`, tid, orderID)
	if err != nil {
		return err
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil || len(ids) == 0 {
		return err
	}
	return s.RemitTx(ctx, tx, tid, ids, arrived, fees, ref, actor)
}

// RemitTx is Remit inside the caller's transaction.
func (s *PGStore) RemitTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, ids []string, arrived, fees money.Piasters, ref string, actor orders.Actor) error {
	today := time.Now().UTC().Format("2006-01-02")
	// One CL- number for everything handed over together.
	number, err := numbers.Next(ctx, tx, tid, numbers.Remittance)
	if err != nil {
		return err
	}
	// Lock and read every line first, then share the handover across them.
	lines := make([]CollectionItem, 0, len(ids))
	amounts := make([]money.Piasters, 0, len(ids))
	for _, id := range ids {
		var c CollectionItem
		err := tx.QueryRow(ctx,
			`SELECT id::text, COALESCE(order_id::text, ''), amount_piasters, fees_piasters, status
			 FROM collections WHERE tenant_id = $1 AND id = koko_uuid($2) FOR UPDATE`,
			tid, id,
		).Scan(&c.ID, &c.OrderID, &c.Amount, &c.Fees, &c.Status)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		lines = append(lines, c)
		amounts = append(amounts, c.Amount)
	}
	arrivedOf, feesOf := SplitRemittance(amounts, arrived, fees)
	for i := range lines {
		c := &lines[i]
		RecordRemittance(c, arrivedOf[i], feesOf[i], ref, today)
		if _, err := tx.Exec(ctx,
			`UPDATE collections SET fees_piasters = $1, status = $2, remitted_at = $3, remittance_ref = $4, short_amount_piasters = $5, remittance_number = $8
			 WHERE tenant_id = $6 AND id = koko_uuid($7)`,
			c.Fees, c.Status, c.RemittedAt, c.RemittanceRef, c.ShortAmount, tid, c.ID, number,
		); err != nil {
			return err
		}
		if c.OrderID != "" && s.orders != nil {
			if err := s.orders.RecordRemittance(ctx, tx, tid, c.OrderID, arrivedOf[i]+feesOf[i], feesOf[i], ref, actor); err != nil {
				return err
			}
		}
	}
	return nil
}

// ResolveShort settles a short line: the missing money arrived, or it was a fee (mode "fees").
// Either way the order's money record gets the same line (audit A31: only the collection line
// changed, so the order showed less remitted than really arrived).
func (s *PGStore) ResolveShort(ctx context.Context, tid uuid.UUID, id, mode string, actor orders.Actor) error {
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var short money.Piasters
		var fees money.Piasters
		var orderID, ref string
		err := tx.QueryRow(ctx,
			`SELECT short_amount_piasters, fees_piasters, COALESCE(order_id::text, ''), remittance_ref FROM collections WHERE tenant_id = $1 AND id = koko_uuid($2) AND status = 'short' FOR UPDATE`,
			tid, id,
		).Scan(&short, &fees, &orderID, &ref)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if mode == "fees" {
			fees += short
		}
		if _, err := tx.Exec(ctx,
			`UPDATE collections SET status = 'remitted', fees_piasters = $1, short_amount_piasters = 0 WHERE tenant_id = $2 AND id = koko_uuid($3)`,
			fees, tid, id,
		); err != nil {
			return err
		}
		if orderID == "" || s.orders == nil || short <= 0 {
			return nil
		}
		fee := money.Piasters(0)
		if mode == "fees" {
			fee = short
		}
		return s.orders.RecordRemittance(ctx, tx, tid, orderID, short, fee, ref, actor)
	})
}
