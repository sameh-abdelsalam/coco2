package orders

import (
	"context"
	"errors"
	"unicode/utf8"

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

// lockAlike makes orders that look alike be saved one after the other, so the second sees the first:
// one phone (the customer it made, the same products sent twice), and for a store order one device or
// one written address (a script's orders sent together, signals.go and flood.go). Orders of
// different buyers never meet here. Always in this order, so two orders never hold each other.
func lockAlike(ctx context.Context, tx pgx.Tx, tid uuid.UUID, o FullOrder, cart uuid.UUID) error {
	lock := func(kind, value string) error {
		_, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, "order-"+kind+":"+tid.String()+":"+value)
		return err
	}
	if err := lock("phone", customers.NormalizePhone(o.CustomerPhone)); err != nil || o.Channel != "store" {
		return err
	}
	var device string
	err := tx.QueryRow(ctx, `SELECT client_ip || ' ' || user_agent FROM storefront_carts WHERE tenant_id = $1 AND id = $2 AND client_ip <> ''`, tid, cart).Scan(&device)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	if device != "" {
		if err := lock("device", device); err != nil {
			return err
		}
	}
	if utf8.RuneCountInString(o.CustomerAddress) < placeLetters {
		return nil
	}
	return lock("place", o.CustomerAddress)
}
