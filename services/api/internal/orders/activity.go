package orders

import (
	"context"
	"net/http"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
)

// RecordActivity notes that a team member did something to an order (Team > performance counts
// these, migration 0022). It never fails the action: a lost line only makes a count one short.
func (s *Store) RecordActivity(ctx context.Context, tid uuid.UUID, userID, action string, orderIDs ...string) {
	uid, err := uuid.Parse(userID)
	if err != nil || len(orderIDs) == 0 {
		return
	}
	_ = db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		for _, id := range orderIDs {
			if _, err := tx.Exec(ctx, `INSERT INTO team_activity (tenant_id, user_id, action, order_id) VALUES ($1, $2, $3, $4::uuid)`,
				tid, uid, action, id); err != nil {
				return err
			}
		}
		return nil
	})
}

// record is RecordActivity for the signed-in member of a request.
func (h *Handler) record(r *http.Request, action string, orderIDs ...string) {
	c, _ := auth.ClaimsFromContext(r.Context())
	h.store.RecordActivity(r.Context(), auth.TenantID(r), c.UserID, action, orderIDs...)
}

func succeededIDs(res BulkResult) []string {
	out := make([]string, 0, len(res.Succeeded))
	for _, it := range res.Succeeded {
		out = append(out, it.ID)
	}
	return out
}

// approvedOrOwner lets a protected step (refund, reopen, delete) through for the owner, or for a
// team member whose request carries a manager's authenticator approval (managerauth gate). The
// owner PIN is gone (owner, 2026-11-26).
func approvedOrOwner(w http.ResponseWriter, r *http.Request) bool {
	c, _ := auth.ClaimsFromContext(r.Context())
	if c.Role == "owner" {
		return true
	}
	if ap, ok := auth.ApprovalFrom(r.Context()); ok && ap.ManagerName != "" {
		return true
	}
	auth.WriteApprovalNeeded(w)
	return false
}
