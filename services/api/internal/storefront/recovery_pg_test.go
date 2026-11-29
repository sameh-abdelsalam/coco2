package storefront

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/catalog"
	"koko/services/api/internal/db"
	"koko/services/api/internal/discounts"
	"koko/services/api/internal/integrations"
	"koko/services/api/internal/orders"
	"koko/services/api/internal/platform/testdb"
	"koko/services/api/internal/settings"
)

// A store cart with a phone left without an order becomes an abandoned cart; the first recovery
// message goes after its delay, the second after its own with the discount code, never twice, and
// the cart is marked recovered after a message once it becomes an order. A cart without a phone,
// or a store with recovery off, gets nothing.
func TestCartRecovery(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "rc-"+suffix, "المالك", "rc-"+suffix+"@example.com", "hash")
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
		if err := svc.sweepTenant(ctx, tid, "https://kokoorders.online/store/rc-"+suffix, at); err != nil {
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
	exec(`INSERT INTO store_settings (tenant_id, cart_recovery) VALUES ($1, $2::jsonb)
		ON CONFLICT (tenant_id) DO UPDATE SET cart_recovery = EXCLUDED.cart_recovery`,
		`{"enabled":true,"abandonAfterMinutes":15,"messages":[{"enabled":true,"delayMinutes":30,"text":""},{"enabled":true,"delayMinutes":120,"text":"عرض خاص يا {name} {link}","couponId":"`+code.ID+`"},{"enabled":true,"delayMinutes":600,"text":""}],"quietHours":{"enabled":false,"from":23,"to":9},"weeklyLimit":0}`)
	exec(`INSERT INTO whatsapp_links (tenant_id, state, detail, updated_at) VALUES ($1, 'connected', '', NOW())
		ON CONFLICT (tenant_id) DO UPDATE SET state = 'connected'`)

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
	if !strings.Contains(text, "سارة") || !strings.Contains(text, "https://kokoorders.online/store/rc-"+suffix+"?cart=") || phone != "201012345678" {
		t.Fatalf("first message %q to %q", text, phone)
	}

	sweep(start.Add(110 * time.Minute)) // 130 minutes idle: the second message, with the code
	if messages() != 2 {
		t.Fatalf("messages after the second delay = %d, want 2", messages())
	}
	if n := count(`SELECT COUNT(*) FROM whatsapp_outbox WHERE tenant_id = $1 AND kind = 'cart_recovery' AND text LIKE 'عرض خاص يا سارة%' AND text LIKE '%` + code.Code + `%10%%'`); n != 1 {
		t.Fatal("second message lacks the custom text or the discount code")
	}

	// The link in the message reopens the same cart with the customer's details.
	token := text[strings.Index(text, "?cart=")+len("?cart="):]
	if i := strings.IndexAny(token, " \n"); i >= 0 {
		token = token[:i]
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
	if messages() != 3 {
		t.Fatal("a recovered cart got another message")
	}

}
