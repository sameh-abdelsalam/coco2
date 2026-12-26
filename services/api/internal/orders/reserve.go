package orders

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/customers"
	"coco/services/api/internal/db"
	"coco/services/api/internal/numbers"
)

// Numbers are an order's numbers taken before its transaction opens. A counter's row stays locked
// until the transaction that moved it commits, so taking them inside made every order of one store
// wait until the one before it was saved whole (crowd test 2026-12-26); taken alone they hold it for a
// moment, and any number of orders of one store are saved at once.
type Numbers struct {
	Order    string // OR-10401
	Customer string // CU-1001, for a phone the store does not know yet
}

// TakeNumbers takes the numbers of a new order from this phone.
func (s *Store) TakeNumbers(ctx context.Context, tid uuid.UUID, phone string) (Numbers, error) {
	var n Numbers
	err := db.WithTenantTxAgain(ctx, s.pool, tid, func(tx pgx.Tx) error {
		n = Numbers{}
		known := true
		if phone = customers.NormalizePhone(phone); phone != "" {
			if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM customers WHERE tenant_id = $1 AND `+samePhone+`)`, tid, phone).Scan(&known); err != nil {
				return err
			}
		}
		var err error
		if n.Order, err = nextOrderNumber(ctx, tx, tid); err != nil || known {
			return err
		}
		n.Customer, err = numbers.Next(ctx, tx, tid, "CU")
		return err
	})
	return n, err
}

// ReturnNumbers gives back the numbers of an order that was refused, so the count has no gap. One
// taken after them keeps its own, and the gap stays.
func (s *Store) ReturnNumbers(ctx context.Context, tid uuid.UUID, n Numbers) {
	_ = db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		for _, number := range []string{n.Order, n.Customer} {
			if number == "" {
				continue
			}
			if _, err := tx.Exec(ctx, `UPDATE op_counters SET last = last - 1 WHERE tenant_id = $1 AND kind = split_part($2, '-', 1)
				AND last = split_part($2, '-', 2)::bigint`, tid, number); err != nil {
				return err
			}
		}
		return nil
	})
}
