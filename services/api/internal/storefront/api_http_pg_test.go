package storefront

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/catalog"
	"koko/services/api/internal/discounts"
	"koko/services/api/internal/integrations"
	"koko/services/api/internal/orders"
	"koko/services/api/internal/platform/testdb"
	"koko/services/api/internal/settings"
	"koko/services/api/internal/storekeys"
)

// The store API from the outside, as a store's own server or site calls it: the key, then the
// products with their prices in pounds, a cart, an order (owner 2026-12-07: "is it all working").
func TestStoreAPIOverHTTP(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	s := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+s, "api-"+s, "المالك", "", "api-"+s+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	apps := integrations.NewPGStore(pool)
	if _, err := apps.Install(ctx, tid, "cod", "payment", "الدفع عند الاستلام", integrations.IntegrationSettings{}); err != nil {
		t.Fatal(err)
	}
	if _, err := apps.Install(ctx, tid, "own", "shipping", "مناديب المتجر", integrations.IntegrationSettings{IsDefault: true,
		Rates: map[string]integrations.GovernorateRate{"القاهرة": {Ships: true, ShippingPrices: integrations.ShippingPrices{Price: p(6000)}}}}); err != nil {
		t.Fatal(err)
	}
	cat := catalog.NewPGStore(pool)
	prod, err := cat.CreateProduct(ctx, tid, catalog.Product{Name: "منتج " + s, Code: "AP-" + s, Category: catalog.Uncategorized,
		Status: "published", Variants: []catalog.ProductVariant{{Name: "أساسي", Price: 45050, Stock: 5}}})
	if err != nil {
		t.Fatal(err)
	}
	keys := storekeys.NewStore(pool)
	_, secret, err := keys.CreateSecret(ctx, tid, "خادم المتجر")
	if err != nil {
		t.Fatal(err)
	}
	svc := NewService(pool, cat, settings.NewStore(pool), apps, discounts.NewPGStore(pool), orders.NewStore(pool))
	r := chi.NewRouter()
	r.Route("/storefront", func(r chi.Router) {
		r.Use(storekeys.CORS)
		r.Use(storekeys.RequireStore(keys, nil))
		NewHandler(svc, nil).Routes(r)
	})
	call := func(method, path, key, origin string, body any, out any) int {
		t.Helper()
		var buf bytes.Buffer
		if body != nil {
			_ = json.NewEncoder(&buf).Encode(body)
		}
		req := httptest.NewRequest(method, "/storefront"+path, &buf)
		req.Header.Set("Content-Type", "application/json")
		if key != "" {
			req.Header.Set(storekeys.HeaderKey, key)
		}
		if origin != "" {
			req.Header.Set("Origin", origin)
		}
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		if out != nil && rec.Code < 300 {
			if err := json.Unmarshal(rec.Body.Bytes(), out); err != nil {
				t.Fatalf("%s %s: %v (%s)", method, path, err, rec.Body.String())
			}
		}
		return rec.Code
	}

	if c := call("GET", "/products", "", "", nil, nil); c != http.StatusUnauthorized {
		t.Fatalf("no key = %d", c)
	}
	if c := call("GET", "/products", "sk_live_wrong", "", nil, nil); c != http.StatusUnauthorized {
		t.Fatalf("wrong key = %d", c)
	}
	if c := call("GET", "/products", secret, "https://evil.example", nil, nil); c != http.StatusForbidden {
		t.Fatalf("secret key from a browser = %d", c)
	}

	// Prices travel in pounds: 45050 piasters is 450.5.
	var page struct {
		Data []struct {
			ID        string  `json:"id"`
			PriceFrom float64 `json:"priceFrom"`
			Variants  []struct {
				ID    string  `json:"id"`
				Price float64 `json:"price"`
			} `json:"variants"`
		} `json:"data"`
		Total int `json:"total"`
	}
	if c := call("GET", "/products", secret, "", nil, &page); c != http.StatusOK || page.Total != 1 || page.Data[0].PriceFrom != 450.5 ||
		len(page.Data[0].Variants) != 1 || page.Data[0].Variants[0].Price != 450.5 {
		t.Fatalf("products = %d %+v", c, page)
	}
	if c := call("GET", "/products/"+prod.ID, secret, "", nil, nil); c != http.StatusOK {
		t.Fatalf("one product = %d", c)
	}
	for _, path := range []string{"/config", "/page?name=home", "/categories"} {
		if c := call("GET", path, secret, "", nil, nil); c != http.StatusOK {
			t.Fatalf("%s = %d", path, c)
		}
	}

	// A cart: the price comes from the catalog, shipping from the governorate.
	var cart struct {
		ID     string `json:"id"`
		Totals struct {
			Total float64 `json:"total"`
		} `json:"totals"`
	}
	body := map[string]any{"items": []map[string]any{{"productId": prod.ID, "quantity": 2}}, "governorate": "القاهرة"}
	if c := call("POST", "/carts", secret, "", body, &cart); c != http.StatusCreated && c != http.StatusOK || cart.Totals.Total != 961 {
		t.Fatalf("cart = %d %+v", c, cart)
	}
	var order struct {
		OrderNumber string  `json:"orderNumber"`
		Total       float64 `json:"total"`
	}
	in := map[string]any{"customerName": "أحمد علي", "customerPhone": "01012345678", "address": "شارع النيل، المعادي"}
	if c := call("POST", "/carts/"+cart.ID+"/checkout", secret, "", in, &order); c != http.StatusCreated || order.OrderNumber == "" || order.Total != 961 {
		t.Fatalf("checkout = %d %+v", c, order)
	}
	if c := call("GET", "/orders/"+order.OrderNumber+"?phone=01012345678", secret, "", nil, nil); c != http.StatusOK {
		t.Fatalf("track = %d", c)
	}
}
