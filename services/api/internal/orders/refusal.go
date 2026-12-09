package orders

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
)

// DisputeRefusal marks a refused order as the courier's mistake, or takes the mark back (owner,
// 2026-12-09). The refusal stays in the store's own record and leaves the platform rating
// (platform_rating, migration 0089), so a wrong courier status cannot mark a customer risky
// for every store.
func (s *Store) DisputeRefusal(ctx context.Context, tid uuid.UUID, orderID string, disputed bool, actor Actor) (OrderView, error) {
	var v OrderView
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		st, err := s.beginStep(ctx, tx, tid, orderID, actor)
		if err != nil {
			return err
		}
		if st.order.DeliveryStatus != "delivery_refused" {
			return &StepError{Message: "هذا الطلب ليس مرفوضًا."}
		}
		if st.order.RefusalDisputed == disputed {
			return &StepError{Message: "لم يتغير شيء."}
		}
		if _, err := tx.Exec(ctx, `UPDATE orders SET refusal_disputed = $3 WHERE tenant_id = $1 AND id = koko_uuid($2)`, tid, orderID, disputed); err != nil {
			return err
		}
		st.order.RefusalDisputed = disputed
		if disputed {
			st.note("status", "سُجّل الرفض خطأً من المندوب، فلا يُحسب في تقييم العميل على المنصة")
		} else {
			st.note("status", "أُلغيت علامة خطأ المندوب، فعاد الرفض إلى تقييم العميل على المنصة")
		}
		if _, err := s.finishStep(st); err != nil {
			return err
		}
		saved, err := loadOrder(ctx, tx, tid, orderID, false)
		if err != nil {
			return err
		}
		v = viewOf(saved, st.rules)
		return nil
	})
	return v, err
}
