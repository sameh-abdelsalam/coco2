package storefront

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/ads"
	"coco/services/api/internal/auth"
	"coco/services/api/internal/catalog"
	"coco/services/api/internal/db"
	"coco/services/api/internal/discounts"
	"coco/services/api/internal/integrations"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/testdb"
	"coco/services/api/internal/settings"
)

// The whole ad path: a visit from a Meta ad keeps its source on the cart and the order, a store
// event and the order's purchase are sent from the server to Meta with the same purchase id the
// browser uses and a hashed phone, every answer is logged, a refused key is not retried, the
// product feed lists the product, and a short link counts its click.
func TestAdTracking(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "ad-"+suffix, "المالك", "", "ad-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	apps := integrations.NewPGStore(pool)
	if _, err := apps.Install(ctx, tid, "cod", "payment", "الدفع عند الاستلام", integrations.IntegrationSettings{}); err != nil {
		t.Fatal(err)
	}
	if _, err := apps.Install(ctx, tid, "own", "shipping", "مناديب المتجر", integrations.IntegrationSettings{
		Rates: map[string]integrations.GovernorateRate{"القاهرة": {Ships: true, ShippingPrices: integrations.ShippingPrices{Price: p(5000)}}}}); err != nil {
		t.Fatal(err)
	}
	cat := catalog.NewPGStore(pool)
	prod, err := cat.CreateProduct(ctx, tid, catalog.Product{Name: "ساعة " + suffix, Code: "W-" + suffix, Category: catalog.Uncategorized,
		Status: "published", Variants: []catalog.ProductVariant{{Name: "أساسي", Price: 30000, Stock: 5}}})
	if err != nil {
		t.Fatal(err)
	}
	set := settings.NewStore(pool)
	svc := NewService(pool, cat, set, apps, discounts.NewPGStore(pool), orders.NewStore(pool))

	// A fake Meta and TikTok: Meta accepts, TikTok refuses the key.
	var mu sync.Mutex
	var metaBodies []map[string]any
	platform := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		if strings.Contains(r.URL.Path, "google") {
			return // the purchase; the cart went to Google from the browser alone
		}
		if strings.Contains(r.URL.Path, "tiktok") {
			_, _ = w.Write([]byte(`{"code":40001,"message":"invalid access token"}`))
			return
		}
		var m map[string]any
		_ = json.Unmarshal(body, &m)
		mu.Lock()
		metaBodies = append(metaBodies, m)
		mu.Unlock()
		_, _ = w.Write([]byte(`{"events_received":1}`))
	}))
	defer platform.Close()

	tracking := `{"meta":{"enabled":true,"id":"111","serverEvents":true,"token":"T"},"tiktok":{"enabled":true,"id":"222","serverEvents":true,"token":"BAD"},
		"google":{"enabled":true,"id":"G-1","serverEvents":true,"token":"S"},"serverSide":true,"purchaseAt":"ordered","confirmedOrders":true}`
	if _, err := set.Save(ctx, tid, settings.Settings{Tracking: json.RawMessage(tracking)}); err != nil {
		t.Fatal(err)
	}
	cfg, err := svc.Config(ctx, tid)
	if err != nil || len(cfg.Tracking.Pixels) != 3 || cfg.Tracking.Pixels[0].ID != "111" {
		t.Fatalf("public tracking: %+v %v", cfg.Tracking, err)
	}

	items := []CartItem{{ProductID: prod.ID, Quantity: 1}}
	gov := "القاهرة"
	cart, err := svc.CreateCart(ctx, tid, CartPatch{Items: &items, Governorate: &gov, Attribution: &Attribution{Source: "facebook", Campaign: "eid", Fbclid: "abc", Fbp: "fb.1.1.1"}})
	if err != nil {
		t.Fatal(err)
	}
	svc.setCartClient(ctx, tid, cart.ID, "41.1.1.1", "Mozilla/5.0", true)
	if err := svc.RecordEvent(ctx, tid, StoreEvent{Name: ads.AddToCart, EventID: "atc-1", CartID: cart.ID, Value: 300,
		Items: []ads.Item{{ID: prod.ID, Price: 300, Quantity: 1}}}, "41.1.1.1", "Mozilla/5.0"); err != nil {
		t.Fatal(err)
	}
	if err := svc.RecordEvent(ctx, tid, StoreEvent{Name: "Hack", EventID: "x"}, "", ""); err != ErrBadEvent {
		t.Fatalf("unknown event: %v", err)
	}
	res, err := svc.Checkout(ctx, tid, uuid.MustParse(cart.ID), CheckoutInput{Name: "منى سمير", Phone: "01012345678", Address: "شارع 9"})
	if err != nil {
		t.Fatal(err)
	}
	var source, campaign string
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT source, attribution->>'campaign' FROM orders WHERE tenant_id = $1 AND order_number = $2`, tid, res.OrderNumber).Scan(&source, &campaign)
	}); err != nil || source != "meta" || campaign != "eid" {
		t.Fatalf("order source %q campaign %q: %v", source, campaign, err)
	}

	sender := ads.NewSender()
	sender.MetaURL, sender.TikTokURL = platform.URL+"/meta", platform.URL+"/tiktok"
	sender.GoogleURL = platform.URL + "/google"
	w := ads.NewWorker(pool, sender)
	for i := 0; i < 2; i++ { // the second run must not send anything twice
		if err := w.RunOnce(ctx); err != nil {
			t.Fatal(err)
		}
	}
	mu.Lock()
	// The worker drains every store's queue; events other tests left in a shared database are not this store's.
	got := map[string]map[string]any{}
	sent := 0
	for _, b := range metaBodies {
		ev := b["data"].([]any)[0].(map[string]any)
		if id, _ := ev["event_id"].(string); id != "atc-1" && id != "purchase-"+res.OrderNumber {
			continue
		}
		sent++
		got[ev["event_name"].(string)] = ev
	}
	mu.Unlock()
	if sent != 2 || got["AddToCart"] == nil || got["Purchase"] == nil {
		t.Fatalf("meta received %d events of this store: %v", sent, got)
	}
	purchase := got["Purchase"]
	user := purchase["user_data"].(map[string]any)
	if purchase["event_id"] != "purchase-"+res.OrderNumber || user["ph"].([]any)[0] != ads.HashPhone("01012345678") || user["fbp"] != "fb.1.1.1" || user["client_user_agent"] != "Mozilla/5.0" {
		t.Fatalf("purchase: %v", purchase)
	}

	store := ads.NewStore(pool)
	log, health, err := store.Log(ctx, tid, "", 50)
	if err != nil || health.Sent != 3 || health.Failed != 2 {
		t.Fatalf("log health %+v (%d entries): %v", health, len(log), err)
	}
	for _, e := range log {
		if e.Platform == "tiktok" && (e.Status != "failed" || e.Attempts != 1 || !strings.Contains(e.Error, "invalid access token")) {
			t.Fatalf("tiktok refusal not logged once: %+v", e)
		}
	}
	perf, err := store.Performance(ctx, tid, mustDay("2000-01-01"), mustDay("2100-01-01"))
	if err != nil || len(perf) != 1 || perf[0].Platform != "meta" || perf[0].Campaign != "eid" || perf[0].Orders != 1 {
		t.Fatalf("performance: %+v %v", perf, err)
	}

	// A visitor address the browser event reports is capped like the one saved on the cart.
	if err := svc.RecordEvent(ctx, tid, StoreEvent{Name: ads.PageView, EventID: "pv-ip"}, strings.Repeat("1", 500), "Mozilla/5.0"); err != nil {
		t.Fatal(err)
	}
	var eventIP string
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT payload->'user'->>'ip' FROM ad_events WHERE tenant_id = $1 AND event_id = 'pv-ip'`, tid).Scan(&eventIP)
	}); err != nil || len(eventIP) != 64 {
		t.Fatalf("visitor ip not capped: %q (%v)", eventIP, err)
	}

	feed, err := svc.Feed(ctx, tid, "متجر", "https://cocoorders.com/store/ad-"+suffix)
	if err != nil || !strings.Contains(string(feed), "ساعة "+suffix) || !strings.Contains(string(feed), "300.00 EGP") {
		t.Fatalf("feed: %s %v", feed, err)
	}
	link, err := store.CreateLink(ctx, tid, "عيد", "https://cocoorders.com/store/ad-"+suffix+"?utm_source=facebook", "meta")
	if err != nil {
		t.Fatal(err)
	}
	if target, err := store.Click(ctx, strings.ToLower(link.Code)); err != nil || !strings.Contains(target, "utm_source=facebook") {
		t.Fatalf("click: %q %v", target, err)
	}
	if links, _ := store.ListLinks(ctx, tid); len(links) != 1 || links[0].Clicks != 1 {
		t.Fatalf("clicks not counted: %+v", links)
	}
}

func mustDay(s string) time.Time {
	d, err := time.Parse("2006-01-02", s)
	if err != nil {
		panic(err)
	}
	return d
}
