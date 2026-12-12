package collections

import (
	"context"
	"errors"
	"slices"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/db"
	"coco/services/api/internal/numbers"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/money"
)

var ErrNotFound = errors.New("سجل التحصيل غير موجود.")

// RemitError is a remittance the server refuses, with the message the merchant sees.
type RemitError struct{ Message string }

func (e *RemitError) Error() string { return e.Message }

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

// Remit records a handover the merchant typed in the remittance window: only money already
// collected (held), all from one company or courier, and never more than was collected. A line
// named twice is remitted once, so the same money can never be written twice on an order.
func (s *PGStore) Remit(ctx context.Context, tid uuid.UUID, ids []string, arrived, fees money.Piasters, ref string, actor orders.Actor) error {
	if arrived < 0 || fees < 0 || arrived+fees <= 0 {
		// arrived may be 0 when the company deducted the whole amount as fees.
		return &RemitError{Message: "اكتب المبلغ الذي وصلك، والرسوم لا تكون أقل من صفر."}
	}
	seen := make(map[string]struct{}, len(ids))
	unique := make([]string, 0, len(ids))
	for _, id := range ids {
		if _, dup := seen[id]; dup {
			continue
		}
		seen[id] = struct{}{}
		unique = append(unique, id)
	}
	// One locking order for every remittance: two handovers of the same lines picked in another order
	// would otherwise wait on each other until PostgreSQL ends one as a deadlock.
	slices.Sort(unique)
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		return s.remitTx(ctx, tx, tid, unique, arrived, fees, ref, actor, true)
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
	return s.remitTx(ctx, tx, tid, ids, arrived, fees, ref, actor, false)
}

// remitTx shares one handover across its lines inside the caller's transaction. A line already
// remitted (or short) is refused, so the same money can never be written twice on an order
// (2026-12-01 review). byHand is the remittance window: held lines of one holder, at most what
// was collected; a company statement may also settle a line still out for delivery.
func (s *PGStore) remitTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, ids []string, arrived, fees money.Piasters, ref string, actor orders.Actor, byHand bool) error {
	if arrived < 0 || fees < 0 || arrived+fees <= 0 {
		// Every path validates, not only the window: a statement line must never write a
		// negative or empty remittance onto an order.
		return &RemitError{Message: "مبلغ التوريد غير صحيح."}
	}
	today := time.Now().In(cairo).Format("2006-01-02")
	// Lock and read every line first, then share the handover across them.
	lines := make([]CollectionItem, 0, len(ids))
	amounts := make([]money.Piasters, 0, len(ids))
	var total money.Piasters
	for _, id := range ids {
		var c CollectionItem
		err := tx.QueryRow(ctx,
			`SELECT id::text, COALESCE(order_id::text, ''), COALESCE(order_number, ''), holder, holder_type, amount_piasters, fees_piasters, status
			 FROM collections WHERE tenant_id = $1 AND id = coco_uuid($2) FOR UPDATE`,
			tid, id,
		).Scan(&c.ID, &c.OrderID, &c.OrderNumber, &c.Holder, &c.HolderType, &c.Amount, &c.Fees, &c.Status)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if c.Status == "remitted" || c.Status == "short" {
			return &RemitError{Message: "الطلب " + c.OrderNumber + " سُجّل توريده من قبل."}
		}
		if byHand && c.Status != "held" {
			return &RemitError{Message: "الطلب " + c.OrderNumber + " لم يُحصَّل مبلغه بعد."}
		}
		if byHand && len(lines) > 0 && (c.Holder != lines[0].Holder || c.HolderType != lines[0].HolderType) {
			return &RemitError{Message: "التوريد الواحد يكون من جهة واحدة. اختر طلبات شركة واحدة أو مندوب واحد."}
		}
		lines = append(lines, c)
		amounts = append(amounts, c.Amount)
		total += c.Amount
	}
	if byHand && arrived+fees > total {
		return &RemitError{Message: "المبلغ والرسوم أكبر من المحصَّل (" + total.Format() + ")."}
	}
	// One CL- number for everything handed over together.
	number, err := numbers.Next(ctx, tx, tid, numbers.Remittance)
	if err != nil {
		return err
	}
	arrivedOf, feesOf := SplitRemittance(amounts, arrived, fees)
	for i := range lines {
		c := &lines[i]
		RecordRemittance(c, arrivedOf[i], feesOf[i], ref, today)
		if _, err := tx.Exec(ctx,
			`UPDATE collections SET fees_piasters = $1, status = $2, remitted_at = $3, remittance_ref = $4, short_amount_piasters = $5, remittance_number = $8
			 WHERE tenant_id = $6 AND id = coco_uuid($7)`,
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
	if mode != "received" && mode != "fees" {
		return &RemitError{Message: "اختر: وصل المبلغ الناقص أو كان رسومًا."}
	}
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var short money.Piasters
		var fees money.Piasters
		var orderID, ref string
		err := tx.QueryRow(ctx,
			`SELECT short_amount_piasters, fees_piasters, COALESCE(order_id::text, ''), remittance_ref FROM collections WHERE tenant_id = $1 AND id = coco_uuid($2) AND status = 'short' FOR UPDATE`,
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
			`UPDATE collections SET status = 'remitted', fees_piasters = $1, short_amount_piasters = 0 WHERE tenant_id = $2 AND id = coco_uuid($3)`,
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
