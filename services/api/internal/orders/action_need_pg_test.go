package orders

import (
	"context"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/metachannels"
	"coco/services/api/internal/platform/testdb"
)

// Meta accepts a confirmation, then reports it failed (no payment method): the order shows
// «يحتاج إجراء» with Meta's reason and the billing link, once, even when the webhook comes again.
func TestMetaFailedWebhookReachesTheOrder(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "حقيبة", 10)
	linkWhatsApp(t, s, tid, `{"whatsappEnabled": true, "autoSend": true, "replyHours": 6, "autoCancelHours": 0, "callAbove": 1000}`)
	ctx := context.Background()
	o := newCodOrder(t, s, tid, "حقيبة", 1)

	phoneID, wamid := "PH-"+tid.String()[:8], "wamid."+tid.String()
	err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE whatsapp_outbox SET status = 'sent', wamid = $2 WHERE tenant_id = $1 AND kind = 'confirmation'`, tid, wamid)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO meta_channel_routes (external_id, tenant_id) VALUES ($1, $2)`, phoneID, tid); err != nil {
		t.Fatal(err)
	}
	body := `{"object":"whatsapp_business_account","entry":[{"id":"WABA","changes":[{"field":"messages","value":{"messaging_product":"whatsapp",
		"metadata":{"phone_number_id":"` + phoneID + `"},"statuses":[{"id":"` + wamid + `","status":"failed","timestamp":"1764900000",
		"recipient_id":"201012345678","errors":[{"code":131042,"message":"Business eligibility payment issue"}]}]}}]}]}`
	hook := &metachannels.Sender{OnWhatsAppFailed: s.MarkSendFailed}
	for range 2 { // the second time is Meta sending the same status again
		if _, err := pool.Exec(ctx, `INSERT INTO meta_inbound (body) VALUES ($1)`, body); err != nil {
			t.Fatal(err)
		}
		for i := 0; i < 20; i++ { // other tests' bodies may be in the same queue
			n, err := metachannels.Process(ctx, pool, hook)
			if err != nil {
				t.Fatal(err)
			}
			if n == 0 {
				break
			}
		}
	}

	got, _ := s.Get(ctx, tid, o.ID)
	n := got.ActionNeed
	if got.StatusView != "action_needed" || got.Confirmation.State != "send_failed" || got.Confirmation.Fix != "billing" ||
		n == nil || n.Link == nil || !strings.HasPrefix(n.Link.To, "https://business.facebook.com/billing") ||
		!strings.Contains(got.NeedsActionReason, "وسيلة دفع") {
		t.Fatalf("after the failed webhook: %s %+v %+v", got.StatusView, got.Confirmation, n)
	}
	notes := 0
	for _, h := range got.History {
		if strings.HasPrefix(h.Text, "لم تصل رسالة التأكيد إلى العميل") {
			notes++
		}
	}
	if notes != 1 {
		t.Fatalf("the failure is written %d times, want once", notes)
	}
}

// A text instead of a button puts the waiting order in «يحتاج إجراء» with the words; the buttons
// still work after it.
func TestCustomerTextNeedsActionAndButtonsStillWork(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "حقيبة", 10)
	linkWhatsApp(t, s, tid, `{"whatsappEnabled": true, "autoSend": true, "replyHours": 6, "autoCancelHours": 0, "callAbove": 1000}`)
	ctx := context.Background()
	o := newCodOrder(t, s, tid, "حقيبة", 1)

	if err := s.CustomerWrote(ctx, tid, "201012345678", "ممكن أغير المقاس؟"); err != nil {
		t.Fatal(err)
	}
	got, _ := s.Get(ctx, tid, o.ID)
	if got.StatusView != "action_needed" || got.Confirmation.State != "change_requested" || !strings.Contains(got.NeedsActionReason, "ممكن أغير المقاس؟") {
		t.Fatalf("after the text: %s %+v %q", got.StatusView, got.Confirmation, got.NeedsActionReason)
	}
	if ok, err := s.CustomerReply(ctx, tid, "201012345678", ReplyConfirm, ""); err != nil || !ok {
		t.Fatalf("button after the text: %v %v", ok, err)
	}
	if got, _ = s.Get(ctx, tid, o.ID); got.StatusView != "confirmed_auto" {
		t.Fatalf("after the button: %s", got.StatusView)
	}
}

// «مكالمة فقط» sends no message and waits for the call; «رسالة واتساب فقط» confirms on the button.
func TestBigOrderCallRules(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	ctx := context.Background()

	callOnly := newTenant(t, pool)
	addProduct(t, s, callOnly, "ساعة", 10)
	linkWhatsApp(t, s, callOnly, `{"whatsappEnabled": true, "autoSend": true, "replyHours": 6, "callAbove": 200, "bigOrders": "call"}`)
	o := newCodOrder(t, s, callOnly, "ساعة", 1) // total 250 >= 200
	if o.Confirmation.State != "call_needed" || o.StatusView != "action_needed" || outboxCount(t, s, callOnly, "confirmation") != 0 {
		t.Fatalf("call only: %+v %s outbox %d", o.Confirmation, o.StatusView, outboxCount(t, s, callOnly, "confirmation"))
	}

	waOnly := newTenant(t, pool)
	addProduct(t, s, waOnly, "ساعة", 10)
	linkWhatsApp(t, s, waOnly, `{"whatsappEnabled": true, "autoSend": true, "replyHours": 6, "callAbove": 200, "bigOrders": "whatsapp"}`)
	p := newCodOrder(t, s, waOnly, "ساعة", 1)
	if ok, err := s.CustomerReply(ctx, waOnly, "201012345678", ReplyConfirm, ""); err != nil || !ok {
		t.Fatalf("whatsapp only reply: %v %v", ok, err)
	}
	if got, _ := s.Get(ctx, waOnly, p.ID); got.DeliveryStatus != "confirmed" {
		t.Fatalf("whatsapp only: %s %+v", got.DeliveryStatus, got.Confirmation)
	}
}
