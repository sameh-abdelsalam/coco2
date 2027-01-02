package storefront

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/catalog"
	"coco/services/api/internal/db"
	"coco/services/api/internal/discounts"
	"coco/services/api/internal/integrations"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/testdb"
	"coco/services/api/internal/settings"
)

// A store cart with a phone left without an order becomes an abandoned cart; the first recovery
// message goes after its delay, the second after its own with the discount code, never twice, and
// the cart is marked recovered after a message once it becomes an order. A cart without a phone,
// or a store with recovery off, gets nothing.
func TestCartRecovery(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "rc-"+suffix, "المالك", "", "rc-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	cat := catalog.NewPGStore(pool)
	prod, err := cat.CreateProduct(ctx, tid, catalog.Product{Name: "قميص " + suffix, Code: "SH-" + suffix, Category: catalog.Uncategorized,
		Status: "published", Variants: []catalog.ProductVariant{{Name: "أساسي", Price: 25000, Stock: 5}}})
	if err != nil {
		t.Fatal(err)
	}
	disc := discounts.NewPGStore(pool)
	code, err := disc.Create(ctx, tid, discounts.Discount{Code: "BACK" + strings.ToUpper(suffix[:4]), Type: "percent", Value: 1000, Active: true})
	if err != nil {
		t.Fatal(err)
	}
	svc := NewService(pool, cat, settings.NewStore(pool), integrations.NewPGStore(pool), disc, orders.NewStore(pool))
	orders.SetLinkBase("https://cocoorders.com")

	str := func(s string) *string { return &s }
	items := []CartItem{{ProductID: prod.ID, Quantity: 2}}
	withPhone, err := svc.CreateCart(ctx, tid, CartPatch{Items: &items, Name: str("سارة"), Phone: str("01012345678")})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := svc.CreateCart(ctx, tid, CartPatch{Items: &items}); err != nil { // no phone: never abandoned
		t.Fatal(err)
	}

	exec := func(sql string, args ...any) {
		t.Helper()
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, sql, append([]any{tid}, args...)...)
			return err
		}); err != nil {
			t.Fatal(err)
		}
	}
	count := func(sql string) int {
		t.Helper()
		var n int
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error { return tx.QueryRow(ctx, sql, tid).Scan(&n) }); err != nil {
			t.Fatal(err)
		}
		return n
	}
	sweep := func(at time.Time) {
		t.Helper()
		if err := svc.sweepTenant(ctx, tid, at); err != nil {
			t.Fatal(err)
		}
	}
	messages := func() int {
		return count(`SELECT COUNT(*) FROM whatsapp_outbox WHERE tenant_id = $1 AND kind = 'cart_recovery'`)
	}

	start := time.Now()
	exec(`UPDATE storefront_carts SET updated_at = $2 WHERE tenant_id = $1`, start.Add(-20*time.Minute))

	// Idle 20 minutes: abandoned, but recovery is off and WhatsApp is not linked.
	sweep(start)
	if n := count(`SELECT COUNT(*) FROM abandoned_carts WHERE tenant_id = $1 AND status = 'abandoned'`); n != 1 {
		t.Fatalf("abandoned carts = %d, want 1 (only the cart with a phone)", n)
	}
	sweep(start.Add(time.Hour))
	if messages() != 0 {
		t.Fatal("recovery is off, yet a message was queued")
	}

	// Turn recovery on (first after 30 minutes, second after 2 hours with the code) and link WhatsApp.
	exec(`INSERT INTO store_settings (tenant_id, cart_recovery, wa_messages) VALUES ($1, $2::jsonb, '{"quiet":{"enabled":false,"from":23,"to":9}}')
		ON CONFLICT (tenant_id) DO UPDATE SET cart_recovery = EXCLUDED.cart_recovery, wa_messages = EXCLUDED.wa_messages`,
		`{"enabled":true,"abandonAfterMinutes":15,"messages":[{"enabled":true,"delayMinutes":30},{"enabled":true,"delayMinutes":120,"couponId":"`+code.ID+`"},{"enabled":true,"delayMinutes":600}],"weeklyLimit":0}`)
	exec(`INSERT INTO whatsapp_links (tenant_id, state, detail, updated_at) VALUES ($1, 'connected', '', NOW())
		ON CONFLICT (tenant_id) DO UPDATE SET state = 'connected'`)

	// A minimum above this cart's value: nothing goes, then the minimum is lifted.
	exec(`UPDATE store_settings SET cart_recovery = jsonb_set(cart_recovery, '{minCartValue}', '1000000') WHERE tenant_id = $1`)
	sweep(start.Add(15 * time.Minute))
	if messages() != 0 {
		t.Fatal("a cart under the minimum value got a message")
	}
	exec(`UPDATE store_settings SET cart_recovery = cart_recovery - 'minCartValue' WHERE tenant_id = $1`)

	sweep(start) // 20 minutes idle: not yet
	if messages() != 0 {
		t.Fatal("first message sent before its delay")
	}
	sweep(start.Add(15 * time.Minute)) // 35 minutes idle: the first message
	sweep(start.Add(16 * time.Minute)) // never twice
	if messages() != 1 {
		t.Fatalf("messages after the first delay = %d, want 1", messages())
	}
	var text, phone string
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT text, phone FROM whatsapp_outbox WHERE tenant_id = $1 AND kind = 'cart_recovery' ORDER BY created_at LIMIT 1`, tid).Scan(&text, &phone)
	}); err != nil {
		t.Fatal(err)
	}
	// The cart template with the product line and the «كمّل طلبك» link behind a message link.
	if !strings.Contains(text, "سارة") || !strings.Contains(text, "قميص "+suffix+" × 2") || !strings.Contains(text, "https://cocoorders.com/m/") || phone != "201012345678" {
		t.Fatalf("first message %q to %q", text, phone)
	}

	sweep(start.Add(110 * time.Minute)) // 130 minutes idle: the second message, with the code
	if messages() != 2 {
		t.Fatalf("messages after the second delay = %d, want 2", messages())
	}
	if n := count(`SELECT COUNT(*) FROM whatsapp_outbox WHERE tenant_id = $1 AND kind = 'cart_recovery' AND data->>'key' = 'cart_reminder_2'
		AND data->'values'->>'code' = '` + code.Code + `' AND data->'values'->>'discount' = 'خصم 10%'`); n != 1 {
		t.Fatal("second message lacks the code template or the discount code and its value")
	}

	// The link in the message reopens the same cart with the customer's details.
	link := text[strings.Index(text, "/m/")+len("/m/"):]
	var token string
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT ref FROM message_links WHERE token = $1 AND kind = 'cart'`, link).Scan(&token)
	}); err != nil {
		t.Fatalf("message link %q: %v", link, err)
	}
	restored, err := svc.RestoreCart(ctx, tid, token)
	if err != nil || restored.ID != withPhone.ID || restored.CustomerPhone != "01012345678" || len(restored.Items) != 1 {
		t.Fatalf("restore by the message link: %+v, %v", restored, err)
	}
	if _, err := svc.RestoreCart(ctx, tid, "0000000000000000000000"); err != ErrNotFound {
		t.Fatalf("restore with a wrong token: %v", err)
	}

	sweep(start.Add(590 * time.Minute)) // 610 minutes idle: the third message
	if messages() != 3 {
		t.Fatalf("messages after the third delay = %d, want 3", messages())
	}

	// The same cart becomes an order: recovered after a WhatsApp message, once the messages really
	// reached WhatsApp (a queued or failed message does not count; third live review, H-6).
	exec(`UPDATE whatsapp_outbox w SET status = 'sent', created_at = a.first_sent_at FROM abandoned_carts a
		WHERE w.tenant_id = $1 AND a.tenant_id = $1 AND a.cart_id = $2 AND w.kind = 'cart_recovery'`, withPhone.ID)
	exec(`UPDATE storefront_carts SET order_id = gen_random_uuid(), order_number = 'OR-9001' WHERE tenant_id = $1 AND id = $2`, withPhone.ID)
	sweep(start.Add(2 * time.Hour))
	if n := count(`SELECT COUNT(*) FROM abandoned_carts WHERE tenant_id = $1 AND status = 'recovered_whatsapp' AND order_number = 'OR-9001'`); n != 1 {
		t.Fatal("the ordered cart was not marked recovered after WhatsApp")
	}
	if n := count(`SELECT COUNT(*) FROM notifications WHERE tenant_id = $1 AND kind = 'cart_recovered'`); n != 1 {
		t.Fatalf("recovered cart notifications = %d, want 1", n)
	}
	if messages() != 3 {
		t.Fatal("a recovered cart got another message")
	}

}

// strp is the pointer the cart patch fields want.
func strp(s string) *string { return &s }

// recoveryStore is a fresh store with one published product, ready for a sweep test, with the
// exec, count, messages and sweep helpers the recovery tests share (exec and count always pass
// the tenant id as $1).
type recoveryStore struct {
	svc  *Service
	tid  uuid.UUID
	slug string
	prod catalog.Product
	pool *pgxpool.Pool
	exec func(sql string, args ...any)
	// count runs a scalar query with the tenant id as $1 and any extra args after it.
	count    func(sql string, args ...any) int
	messages func() int
	sweep    func(at time.Time)
}

func newRecoveryStore(t *testing.T) recoveryStore {
	t.Helper()
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "rc-"+suffix, "المالك", "", "rc-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	cat := catalog.NewPGStore(pool)
	prod, err := cat.CreateProduct(ctx, tid, catalog.Product{Name: "قميص " + suffix, Code: "SH-" + suffix, Category: catalog.Uncategorized,
		Status: "published", Variants: []catalog.ProductVariant{{Name: "أساسي", Price: 25000, Stock: 5}}})
	if err != nil {
		t.Fatal(err)
	}
	svc := NewService(pool, cat, settings.NewStore(pool), integrations.NewPGStore(pool), discounts.NewPGStore(pool), orders.NewStore(pool))
	f := recoveryStore{svc: svc, tid: tid, slug: "rc-" + suffix, prod: prod, pool: pool}
	f.exec = func(sql string, args ...any) {
		t.Helper()
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, sql, append([]any{tid}, args...)...)
			return err
		}); err != nil {
			t.Fatal(err)
		}
	}
	f.count = func(sql string, args ...any) int {
		t.Helper()
		var n int
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			return tx.QueryRow(ctx, sql, append([]any{tid}, args...)...).Scan(&n)
		}); err != nil {
			t.Fatal(err)
		}
		return n
	}
	f.messages = func() int {
		return f.count(`SELECT COUNT(*) FROM whatsapp_outbox WHERE tenant_id = $1 AND kind = 'cart_recovery'`)
	}
	f.sweep = func(at time.Time) {
		t.Helper()
		if err := svc.sweepTenant(ctx, tid, at); err != nil {
			t.Fatal(err)
		}
	}
	return f
}

// recoveryOn saves recovery settings (one enabled message after 30 minutes unless the JSON says
// otherwise) and links WhatsApp, so the sweep has what it needs to send.
func (f recoveryStore) recoveryOn(t *testing.T, settings string) {
	t.Helper()
	f.exec(`INSERT INTO store_settings (tenant_id, cart_recovery, wa_messages) VALUES ($1, $2::jsonb, '{"quiet":{"enabled":false,"from":23,"to":9}}')
		ON CONFLICT (tenant_id) DO UPDATE SET cart_recovery = EXCLUDED.cart_recovery, wa_messages = EXCLUDED.wa_messages`, settings)
	f.exec(`INSERT INTO whatsapp_links (tenant_id, state, detail, updated_at) VALUES ($1, 'connected', '', NOW())
		ON CONFLICT (tenant_id) DO UPDATE SET state = 'connected'`)
}

// A suspended store is not swept at all: its link opens nothing (the storefront refuses it), so
// its carts are not registered and no message is queued until the store is active again.
func TestSweepSkipsInactiveStores(t *testing.T) {
	f := newRecoveryStore(t)
	ctx := context.Background()
	items := []CartItem{{ProductID: f.prod.ID, Quantity: 1}}
	if _, err := f.svc.CreateCart(ctx, f.tid, CartPatch{Items: &items, Name: strp("سارة"), Phone: strp("01012345678")}); err != nil {
		t.Fatal(err)
	}
	f.recoveryOn(t, `{"enabled":true,"abandonAfterMinutes":15,"messages":[{"enabled":true,"delayMinutes":30}],"weeklyLimit":0}`)
	f.exec(`UPDATE storefront_carts SET updated_at = $2 WHERE tenant_id = $1`, time.Now().Add(-time.Hour))

	f.exec(`UPDATE tenants SET status = 'suspended' WHERE id = $1`)
	if err := f.svc.SweepCarts(ctx); err != nil {
		t.Fatal(err)
	}
	if n := f.count(`SELECT COUNT(*) FROM abandoned_carts WHERE tenant_id = $1`); n != 0 {
		t.Fatalf("a suspended store's cart was registered: %d", n)
	}
	if n := f.messages(); n != 0 {
		t.Fatalf("a suspended store queued %d messages", n)
	}

	f.exec(`UPDATE tenants SET status = 'active' WHERE id = $1`)
	f.sweep(time.Now())
	if n := f.count(`SELECT COUNT(*) FROM abandoned_carts WHERE tenant_id = $1 AND status = 'abandoned'`); n != 1 {
		t.Fatalf("abandoned carts after reactivation = %d, want 1", n)
	}
	if n := f.messages(); n != 1 {
		t.Fatalf("messages after reactivation = %d, want 1", n)
	}
}

// A cart that comes back after the second message (the first is turned off, which the settings
// allow) is recovered after WhatsApp too, not "on its own": any message the store really sent
// counts, whichever column recorded it.
func TestRecoveredAfterSecondMessageOnly(t *testing.T) {
	f := newRecoveryStore(t)
	ctx := context.Background()
	items := []CartItem{{ProductID: f.prod.ID, Quantity: 1}}
	cart, err := f.svc.CreateCart(ctx, f.tid, CartPatch{Items: &items, Name: strp("سارة"), Phone: strp("01012345678")})
	if err != nil {
		t.Fatal(err)
	}
	f.recoveryOn(t, `{"enabled":true,"abandonAfterMinutes":15,"messages":[
		{"enabled":false,"delayMinutes":30},
		{"enabled":true,"delayMinutes":120}],"weeklyLimit":0}`)
	start := time.Now()
	f.exec(`UPDATE storefront_carts SET updated_at = $2 WHERE tenant_id = $1`, start.Add(-3*time.Hour))

	f.sweep(start) // the first message is off; only the second is due
	if n := f.messages(); n != 1 {
		t.Fatalf("messages = %d, want 1 (the second)", n)
	}
	if n := f.count(`SELECT COUNT(*) FROM abandoned_carts WHERE tenant_id = $1 AND first_sent_at IS NULL AND second_sent_at IS NOT NULL`); n != 1 {
		t.Fatal("the second message did not land on second_sent_at with first_sent_at empty")
	}

	// The cart becomes an order and the message really reached WhatsApp: recovered_whatsapp.
	f.exec(`UPDATE whatsapp_outbox w SET status = 'sent', created_at = a.second_sent_at FROM abandoned_carts a
		WHERE w.tenant_id = $1 AND a.tenant_id = $1 AND a.cart_id = $2 AND w.kind = 'cart_recovery'`, cart.ID)
	f.exec(`UPDATE storefront_carts SET order_id = gen_random_uuid(), order_number = 'OR-9002' WHERE tenant_id = $1 AND id = $2`, cart.ID)
	f.sweep(start.Add(4 * time.Hour))
	if n := f.count(`SELECT COUNT(*) FROM abandoned_carts WHERE tenant_id = $1 AND status = 'recovered_whatsapp' AND order_number = 'OR-9002'`); n != 1 {
		t.Fatal("a cart recovered by the second message was not marked recovered after WhatsApp")
	}
	if n := f.messages(); n != 1 {
		t.Fatal("a recovered cart got another message")
	}
}

// An abandoned cart becomes an order in the list with the order itself, not at the next pass.
func TestCheckoutRecoversItsCart(t *testing.T) {
	f := newRecoveryStore(t)
	f.sells(t)
	ctx := context.Background()
	items := []CartItem{{ProductID: f.prod.ID, Quantity: 1}}
	cart, err := f.svc.CreateCart(ctx, f.tid, CartPatch{Items: &items, Name: strp("سارة علي"), Phone: strp("01012345678"), Governorate: strp("القاهرة")})
	if err != nil {
		t.Fatal(err)
	}
	f.exec(`UPDATE storefront_carts SET updated_at = $2 WHERE tenant_id = $1`, time.Now().Add(-3*time.Hour))
	f.sweep(time.Now())
	if n := f.count(`SELECT COUNT(*) FROM abandoned_carts WHERE tenant_id = $1 AND status = 'abandoned'`); n != 1 {
		t.Fatalf("abandoned carts = %d, want 1", n)
	}
	res, err := f.svc.Checkout(ctx, f.tid, uuid.MustParse(cart.ID), CheckoutInput{Name: "سارة علي", Phone: "01012345678", Address: "شارع النيل، المعادي"})
	if err != nil {
		t.Fatal(err)
	}
	if n := f.count(`SELECT COUNT(*) FROM abandoned_carts WHERE tenant_id = $1 AND status = 'recovered_self' AND order_number = $2 AND recovered_total > 0`, res.OrderNumber); n != 1 {
		t.Fatal("the cart was still abandoned after its order")
	}
}

// A message whose code cannot be used today (stopped) goes as the plain reminder, without a code;
// a code that works goes with its value.
func TestStoppedCodeSendsPlainReminder(t *testing.T) {
	f := newRecoveryStore(t)
	ctx := context.Background()
	suffix := strings.TrimPrefix(f.slug, "rc-")
	code, err := discounts.NewPGStore(f.pool).Create(ctx, f.tid,
		discounts.Discount{Code: "WAIT" + strings.ToUpper(suffix[:4]), Type: "percent", Value: 1000, Active: false})
	if err != nil {
		t.Fatal(err)
	}
	items := []CartItem{{ProductID: f.prod.ID, Quantity: 1}}
	if _, err := f.svc.CreateCart(ctx, f.tid, CartPatch{Items: &items, Name: strp("سارة"), Phone: strp("01012345678")}); err != nil {
		t.Fatal(err)
	}
	f.recoveryOn(t, `{"enabled":true,"abandonAfterMinutes":15,"messages":[
		{"enabled":true,"delayMinutes":30,"couponId":"`+code.ID+`"}],
		"weeklyLimit":0}`)
	f.exec(`UPDATE storefront_carts SET updated_at = $2 WHERE tenant_id = $1`, time.Now().Add(-40*time.Minute))

	f.sweep(time.Now())
	if n := f.count(`SELECT COUNT(*) FROM whatsapp_outbox WHERE tenant_id = $1 AND kind = 'cart_recovery'
		AND data->>'key' = 'cart_reminder_1' AND NOT (data->'values' ? 'code')`); n != 1 {
		t.Fatalf("a stopped code: plain reminders = %d, want 1", n)
	}
}

// Two messages due at once (the quiet hours just ended) never go together: the second waits an hour.
func TestDueMessagesGoApart(t *testing.T) {
	f := newRecoveryStore(t)
	items := []CartItem{{ProductID: f.prod.ID, Quantity: 1}}
	if _, err := f.svc.CreateCart(context.Background(), f.tid, CartPatch{Items: &items, Name: strp("سارة"), Phone: strp("01012345678")}); err != nil {
		t.Fatal(err)
	}
	f.recoveryOn(t, `{"enabled":true,"abandonAfterMinutes":15,"messages":[{"enabled":true,"delayMinutes":30},{"enabled":true,"delayMinutes":240}],"weeklyLimit":0}`)
	start := time.Now()
	f.exec(`UPDATE storefront_carts SET updated_at = $2 WHERE tenant_id = $1`, start.Add(-10*time.Hour))
	for _, c := range []struct {
		after time.Duration
		want  int
	}{{0, 1}, {time.Minute, 1}, {59 * time.Minute, 1}, {61 * time.Minute, 2}} {
		f.sweep(start.Add(c.after))
		if n := f.messages(); n != c.want {
			t.Fatalf("after %s: %d messages, want %d", c.after, n, c.want)
		}
	}
}

// A message set to the longest delay the settings allow (3 days) is sent at the first pass after it,
// and for a day more; an older cart gets nothing.
func TestSendWindowBoundary(t *testing.T) {
	f := newRecoveryStore(t)
	ctx := context.Background()
	items := []CartItem{{ProductID: f.prod.ID, Quantity: 1}}
	atEdge, err := f.svc.CreateCart(ctx, f.tid, CartPatch{Items: &items, Name: strp("سارة"), Phone: strp("01012345678")})
	if err != nil {
		t.Fatal(err)
	}
	pastEdge, err := f.svc.CreateCart(ctx, f.tid, CartPatch{Items: &items, Name: strp("منى"), Phone: strp("01112345678")})
	if err != nil {
		t.Fatal(err)
	}
	f.recoveryOn(t, `{"enabled":true,"abandonAfterMinutes":15,"messages":[{"enabled":true,"delayMinutes":4320}],
		"weeklyLimit":0}`)
	// Postgres keeps microseconds: the boundary must be exact for both carts.
	start := time.Now().Truncate(time.Microsecond)
	f.exec(`UPDATE storefront_carts SET updated_at = $2 WHERE tenant_id = $1 AND id = $3`, start.Add(-SendWindow-time.Minute), atEdge.ID)
	f.exec(`UPDATE storefront_carts SET updated_at = $2 WHERE tenant_id = $1 AND id = $3`, start.Add(-SendWindow-24*time.Hour-time.Minute), pastEdge.ID)

	f.sweep(start)
	sent := func(cartID string) int {
		return f.count(`SELECT COUNT(*) FROM abandoned_carts a JOIN storefront_carts c ON c.tenant_id = a.tenant_id AND c.id = a.cart_id
			WHERE a.tenant_id = $1 AND c.id = $2 AND a.first_sent_at IS NOT NULL`, cartID)
	}
	if n := sent(atEdge.ID); n != 1 {
		t.Fatal("a cart idle a little over 3 days did not get the 3-day message")
	}
	if n := sent(pastEdge.ID); n != 0 {
		t.Fatal("a cart idle over 4 days got a message")
	}
}
