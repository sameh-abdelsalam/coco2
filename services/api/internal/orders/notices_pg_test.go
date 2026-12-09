package orders

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
)

func noticeCount(t *testing.T, s *Store, tid uuid.UUID, kind string) int {
	t.Helper()
	var n int
	_ = db.WithTenantTx(context.Background(), s.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(context.Background(), `SELECT COUNT(*) FROM notifications WHERE tenant_id = $1 AND kind = $2`, tid, kind).Scan(&n)
	})
	return n
}

// The customer's WhatsApp confirmation makes one bell notification; a team member's cancel makes none.
func TestOrderNoticesOnlyWithoutMember(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "حقيبة", 10)
	linkWhatsApp(t, s, tid, `{"whatsappEnabled": true, "autoSend": true, "replyHours": 6, "autoCancelHours": 0, "callAbove": 1000}`)
	ctx := context.Background()

	o := newCodOrder(t, s, tid, "حقيبة", 1)
	if ok, err := s.CustomerReply(ctx, tid, "201012345678", ReplyConfirm, ""); err != nil || !ok {
		t.Fatalf("reply: %v %v", ok, err)
	}
	if n := noticeCount(t, s, tid, "order_confirmed"); n != 1 {
		t.Fatalf("confirmed notices: %d, want 1", n)
	}
	if _, err := s.RunAction(ctx, tid, o.ID, "cancel", ActionInput{Reason: "تجربة"}, Actor{Name: "sam", Member: true}); err != nil {
		t.Fatal(err)
	}
	if n := noticeCount(t, s, tid, "order_cancelled"); n != 0 {
		t.Fatalf("a member's cancel made %d notices", n)
	}
}
