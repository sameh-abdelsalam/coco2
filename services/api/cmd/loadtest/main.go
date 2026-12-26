// Command loadtest sends many requests at once to a CoCo Orders API filled by tools/loadtest/seed.sql and
// reports how fast each endpoint answers (owner, 2026-11-30). It is a test tool only: it signs
// owner tokens with the test server's APP_SECRET and must never be pointed at the live platform.
//
//	APP_SECRET=... loadtest -db postgres://postgres@127.0.0.1:5440/coco_load -c 200 -d 60s
package main

import (
	"bytes"
	"cmp"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"crypto/tls"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"math/rand/v2"
	"net"
	"net/http"
	"net/url"
	"os"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/metachannels"
	"coco/services/api/internal/platform/seal"
)

type store struct {
	id, user, token, key string
	slug                 string
	phone                string // the owner's sign-in mobile (seed password LoadTest-Pass-123)
	shipping             string // the shipping company setUpCheckout added
	big                  bool
	orders, phones       []string
	products, variants   []string
	orderCount           int
	mu                   sync.Mutex
	newOrders            []string // orders still new: each confirm takes one, so the engine moves a real order
}

// takeNew hands out one new order of the store, never the same one twice.
func (s *store) takeNew() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	if len(s.newOrders) == 0 {
		return ""
	}
	id := s.newOrders[len(s.newOrders)-1]
	s.newOrders = s.newOrders[:len(s.newOrders)-1]
	return id
}

type stat struct {
	mu     sync.Mutex
	took   []time.Duration
	errors int
	codes  map[int]int
	sample string
}

type endpoint struct {
	name   string
	weight int
	store  bool // a store (customer) request with the store key, not the dashboard
	call   func(s *store, rng *rand.Rand) (method, path string, body any)
	// flow, when set, replaces call: several requests timed as one (cart then checkout).
	flow func(c *http.Client, base string, s *store, rng *rand.Rand) (int, time.Duration, string)
}

func main() {
	base := flag.String("base", "http://127.0.0.1:8095/api/v1", "API address")
	dbURL := flag.String("db", "postgres://postgres@127.0.0.1:5440/coco_load?sslmode=disable", "superuser address of the test database (reads ids only)")
	conc := flag.Int("c", 100, "requests in flight at once")
	dur := flag.Duration("d", 60*time.Second, "how long to run")
	mix := flag.String("mix", "all", "admin, store or all")
	storeKeys := flag.Int("keys", 40, "stores that get a store key for store traffic (the big ones first)")
	writes := flag.Bool("writes", true, "include writes (store carts)")
	probe := flag.Bool("probe", false, "time each dashboard endpoint once, one request at a time")
	creds := flag.String("creds", "", "write the first keyed store's owner token and store key to this file (two lines) and stop, for scanners")
	lifeStages := flag.String("life", "", "a real day: buyers at once and for how long, stage by stage, like 200:2m,1000:5m")
	faults := flag.String("faults", "", "with -life: the file faults.sh writes what it broke to")
	sent := flag.String("sent", "", "with -life: the file e2e/fake-graph.mjs writes each message to")
	flag.Parse()
	// Hard guard: this tool signs owner tokens and writes orders, so both targets must be
	// loopback. A comment saying "never live" is not a safeguard against a copied command.
	for _, target := range []string{*base, *dbURL} {
		if !loopbackTarget(target) {
			fmt.Fprintf(os.Stderr, "refusing non-loopback target %q: loadtest runs only against a throwaway local copy\n", target)
			os.Exit(2)
		}
	}
	if *conc < 1 || *conc > 10000 || *storeKeys < 0 || *dur <= 0 || (*mix != "all" && *mix != "admin" && *mix != "store") {
		fmt.Fprintln(os.Stderr, "-c must be 1..10000, -keys >= 0, -d > 0 and -mix one of all/admin/store")
		os.Exit(2)
	}
	secret := os.Getenv("APP_SECRET")
	if secret == "" {
		fmt.Fprintln(os.Stderr, "APP_SECRET is required")
		os.Exit(2)
	}
	ctx := context.Background()
	stores, err := loadStores(ctx, *dbURL, secret)
	if err != nil {
		fmt.Fprintln(os.Stderr, "reading the test data:", err)
		os.Exit(1)
	}
	client := &http.Client{Timeout: 30 * time.Second, Transport: &http.Transport{MaxIdleConns: 4000, MaxIdleConnsPerHost: 4000, MaxConnsPerHost: 0}}
	if *lifeStages != "" {
		stages, err := parseStages(*lifeStages)
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(2)
		}
		client.Transport.(*http.Transport).TLSClientConfig = &tls.Config{InsecureSkipVerify: true} // #nosec G402 -- this machine's own test certificate (loopbackTarget)
		keyed := giveKeys(client, *base, stores, *storeKeys)
		if len(keyed) == 0 {
			fmt.Fprintln(os.Stderr, "no store got a key: the test stores are refused, check the seed")
			os.Exit(1)
		}
		if err := connectWhatsApp(ctx, *dbURL, secret, keyed); err != nil {
			fmt.Fprintln(os.Stderr, "whatsapp channels:", err)
			os.Exit(1)
		}
		if !runLife(ctx, *base, *dbURL, keyed, stages, *faults, *sent) {
			os.Exit(1)
		}
		return
	}
	eps := endpoints(*writes)
	if *probe {
		// One request at a time per dashboard endpoint, for the biggest and a small store: the
		// time one merchant waits with nothing else running.
		client.Timeout = 120 * time.Second
		rng := rand.New(rand.NewPCG(1, 2))
		for _, s := range []*store{stores[0], stores[len(stores)-1]} {
			fmt.Printf("\nstore with %d orders\n", s.orderCount)
			for _, e := range eps {
				if e.store || e.flow != nil {
					continue
				}
				method, path, body := e.call(s, rng)
				code, took, msg, _ := send(client, *base, method, path, body, s, false, rng)
				fmt.Printf("%-34s %4d %8.0f ms %s\n", e.name, code, float64(took.Microseconds())/1000, msg)
			}
		}
		return
	}
	keyed := giveKeys(client, *base, stores, *storeKeys)
	// No key means the stores are refused (a stopped or unpaid seed); a run then measures only refusals.
	if (*storeKeys > 0 || *creds != "") && len(keyed) == 0 {
		fmt.Fprintln(os.Stderr, "no store got a key: the test stores are refused, check the seed")
		os.Exit(1)
	}
	if *creds != "" {
		if err := os.WriteFile(*creds, []byte(keyed[0].token+"\n"+keyed[0].key+"\n"), 0o600); err != nil {
			fmt.Fprintln(os.Stderr, "writing creds:", err)
			os.Exit(1)
		}
		return
	}
	fakeGraph := os.Getenv("PLATFORM_WA_GRAPH_URL") != ""
	if fakeGraph {
		if err := connectWhatsApp(ctx, *dbURL, secret, keyed); err != nil {
			fmt.Println("whatsapp channels:", err)
		}
	}

	var pick []endpoint
	for _, e := range eps {
		if (*mix == "admin" && e.store) || (*mix == "store" && !e.store) {
			continue
		}
		for range e.weight {
			pick = append(pick, e)
		}
	}
	stats := map[string]*stat{}
	for _, e := range eps {
		stats[e.name] = &stat{codes: map[int]int{}}
	}
	var big, small, withKey []*store
	for _, s := range stores {
		if s.big {
			big = append(big, s)
		} else {
			small = append(small, s)
		}
	}
	withKey = keyed
	fmt.Printf("stores %d (big %d), keyed %d, concurrency %d, duration %s, mix %s\n", len(stores), len(big), len(withKey), *conc, *dur, *mix)

	deadline := time.Now().Add(*dur)
	var total atomic.Int64
	var wg sync.WaitGroup
	for w := range *conc {
		wg.Add(1)
		go func() {
			defer wg.Done()
			rng := rand.New(rand.NewPCG(uint64(w), uint64(time.Now().UnixNano())))
			for time.Now().Before(deadline) {
				e := pick[rng.IntN(len(pick))]
				var s *store
				switch {
				case e.store && len(withKey) > 0:
					s = withKey[rng.IntN(len(withKey))]
				case e.store:
					continue
				case rng.IntN(2) == 0 && len(big) > 0: // half of the dashboard traffic is the big stores
					s = big[rng.IntN(len(big))]
				default:
					pool := small
					if len(pool) == 0 {
						pool = big
					}
					s = pool[rng.IntN(len(pool))]
				}
				var code int
				var took time.Duration
				var msg, path string
				if e.flow != nil {
					code, took, msg = e.flow(client, *base, s, rng)
					if code == 0 && took == 0 {
						continue // nothing to do for this store (no new orders left): not a request
					}
				} else {
					var method string
					var body any
					method, path, body = e.call(s, rng)
					code, took, msg, _ = send(client, *base, method, path, body, s, e.store, rng)
				}
				st := stats[e.name]
				st.mu.Lock()
				st.took = append(st.took, took)
				st.codes[code]++
				if code == 0 || code >= 400 {
					st.errors++
					if st.sample == "" {
						st.sample = fmt.Sprintf("%d %s %s", code, path, msg)
					}
				}
				st.mu.Unlock()
				total.Add(1)
			}
		}()
	}
	wg.Wait()
	report(eps, stats, *dur, total.Load())
	if fakeGraph {
		outboxReport(ctx, *dbURL)
	}
	// A request that is always refused measures nothing: the test itself is stale (the confirmations
	// were refused in every run for two weeks and nobody saw it, 2026-12-26).
	for _, e := range eps {
		if st := stats[e.name]; len(st.took) > 10 && st.errors*10 > len(st.took)*9 {
			fmt.Fprintf(os.Stderr, "%s failed nearly every time: %s\n", e.name, st.sample)
			os.Exit(1)
		}
	}
}

// connectWhatsApp gives each keyed store an official WhatsApp number for confirmations, as the
// Meta connect would, so the worker sends confirmations (to the fake Graph) during the run.
func connectWhatsApp(ctx context.Context, dbURL, secret string, stores []*store) error {
	pool, err := pgxpool.New(ctx, dbURL)
	if err != nil {
		return err
	}
	defer pool.Close()
	sl, err := seal.New(secret, "koko/metachannels/token/v1") // the same purpose as metachannels/seal.go
	if err != nil {
		return err
	}
	for _, s := range stores {
		tid, err := uuid.Parse(s.id)
		if err != nil {
			return err
		}
		ext := "load-" + s.id[:8]
		tok, err := sl.Seal(append(tid[:], ext...), []byte("load-token"))
		if err != nil {
			return err
		}
		if _, err := pool.Exec(ctx, `INSERT INTO meta_channel_routes (external_id, tenant_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, ext, tid); err != nil {
			return err
		}
		if _, err := pool.Exec(ctx, `INSERT INTO meta_channels (tenant_id, kind, external_id, name, sealed_token, confirmations, waba_id)
			VALUES ($1, 'whatsapp', $2, 'رقم تجربة', $3, true, $2) ON CONFLICT (external_id) DO NOTHING`, tid, ext, tok); err != nil {
			return err
		}
		// Meta approved the messages: without it no confirmation is ever sent.
		for _, tpl := range metachannels.Templates {
			c, _ := metachannels.FindCopy(tpl.Key)
			if _, err := pool.Exec(ctx, `INSERT INTO wa_templates (tenant_id, waba_id, name, status) VALUES ($1, $2, $3, 'APPROVED') ON CONFLICT DO NOTHING`, tid, ext, c.Name); err != nil {
				return err
			}
		}
		// The merchant turned on WhatsApp confirmation (confirmation settings).
		if _, err := pool.Exec(ctx, `UPDATE store_settings SET confirmation = COALESCE(confirmation, '{}'::jsonb) || '{"whatsappEnabled": true}' WHERE tenant_id = $1`, tid); err != nil {
			return err
		}
	}
	return nil
}

// outboxReport says how many WhatsApp messages the worker sent during the run and how many wait.
func outboxReport(ctx context.Context, dbURL string) {
	pool, err := pgxpool.New(ctx, dbURL)
	if err != nil {
		fmt.Println("outbox:", err)
		return
	}
	defer pool.Close()
	rows, err := pool.Query(ctx, `SELECT status, count(*) FROM whatsapp_outbox GROUP BY 1 ORDER BY 1`)
	if err != nil {
		fmt.Println("outbox:", err)
		return
	}
	defer rows.Close()
	fmt.Println("\nwhatsapp outbox after the run")
	for rows.Next() {
		var st string
		var n int
		if rows.Scan(&st, &n) == nil {
			fmt.Printf("%-12s %d\n", st, n)
		}
	}
}

func send(c *http.Client, base, method, path string, body any, s *store, storeReq bool, rng *rand.Rand) (int, time.Duration, string, []byte) {
	var rd io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rd = bytes.NewReader(b)
	}
	req, _ := http.NewRequest(method, base+path, rd)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if storeReq {
		req.Header.Set("X-Store-Key", s.key)
		// Every store request comes from its own visitor, as behind nginx.
		req.Header.Set("X-Real-IP", fmt.Sprintf("10.%d.%d.%d", rng.IntN(250), rng.IntN(250), 1+rng.IntN(250)))
	} else {
		req.Header.Set("Authorization", "Bearer "+s.token)
	}
	start := time.Now()
	res, err := c.Do(req)
	if err != nil {
		return 0, time.Since(start), err.Error(), nil
	}
	b, _ := io.ReadAll(res.Body)
	res.Body.Close()
	took := time.Since(start)
	msg := ""
	if res.StatusCode >= 400 {
		msg = strings.TrimSpace(string(b))
		if len(msg) > 200 {
			msg = msg[:200]
		}
	}
	return res.StatusCode, took, msg, b
}

func endpoints(writes bool) []endpoint {
	any1 := func(rng *rand.Rand, list []string) string {
		if len(list) == 0 {
			return "none"
		}
		return list[rng.IntN(len(list))]
	}
	eps := []endpoint{
		{name: "orders: first page", weight: 20, store: false, call: func(s *store, _ *rand.Rand) (string, string, any) { return "GET", "/admin/orders?page=1&limit=30", nil }},
		{name: "orders: needs action tab", weight: 5, store: false, call: func(s *store, _ *rand.Rand) (string, string, any) {
			return "GET", "/admin/orders?tab=action_needed&page=1&limit=30", nil
		}},
		{name: "orders: delivered tab, deep page", weight: 4, store: false, call: func(s *store, rng *rand.Rand) (string, string, any) {
			pages := max(1, s.orderCount/60)
			return "GET", fmt.Sprintf("/admin/orders?tab=delivered&page=%d&limit=30", 1+rng.IntN(pages)), nil
		}},
		{name: "orders: search by phone", weight: 5, store: false, call: func(s *store, rng *rand.Rand) (string, string, any) {
			return "GET", "/admin/orders?search=" + url.QueryEscape(any1(rng, s.phones)) + "&page=1&limit=30", nil
		}},
		{name: "orders: search by name", weight: 3, store: false, call: func(s *store, rng *rand.Rand) (string, string, any) {
			return "GET", "/admin/orders?search=" + url.QueryEscape(fmt.Sprintf("عميل تجربة %d", 1+rng.IntN(100))) + "&page=1&limit=30", nil
		}},
		{name: "orders: this month", weight: 3, store: false, call: func(s *store, _ *rand.Rand) (string, string, any) {
			return "GET", "/admin/orders?period=this_month&page=1&limit=30", nil
		}},
		{name: "order: one", weight: 10, store: false, call: func(s *store, rng *rand.Rand) (string, string, any) {
			return "GET", "/admin/orders/" + any1(rng, s.orders), nil
		}},
		{name: "customers: first page", weight: 6, store: false, call: func(s *store, _ *rand.Rand) (string, string, any) {
			return "GET", "/admin/customers?page=1&limit=30", nil
		}},
		{name: "customers: search", weight: 3, store: false, call: func(s *store, rng *rand.Rand) (string, string, any) {
			return "GET", "/admin/customers?search=" + url.QueryEscape(any1(rng, s.phones)) + "&page=1&limit=30", nil
		}},
		{name: "attention counters", weight: 8, store: false, call: func(s *store, _ *rand.Rand) (string, string, any) { return "GET", "/admin/attention", nil }},
		{name: "reports: overview", weight: 4, store: false, call: func(s *store, _ *rand.Rand) (string, string, any) { return "GET", "/admin/reports/overview", nil }},
		{name: "reports: money", weight: 2, store: false, call: func(s *store, _ *rand.Rand) (string, string, any) { return "GET", "/admin/reports/money", nil }},
		{name: "products: list", weight: 4, store: false, call: func(s *store, _ *rand.Rand) (string, string, any) { return "GET", "/admin/products", nil }},
		{name: "discounts: list", weight: 2, store: false, call: func(s *store, _ *rand.Rand) (string, string, any) { return "GET", "/admin/discounts", nil }},
		{name: "returns: list", weight: 3, store: false, call: func(s *store, _ *rand.Rand) (string, string, any) { return "GET", "/admin/returns", nil }},
		{name: "collections: list", weight: 3, store: false, call: func(s *store, _ *rand.Rand) (string, string, any) { return "GET", "/admin/collections", nil }},
		{name: "damaged: list", weight: 2, store: false, call: func(s *store, _ *rand.Rand) (string, string, any) { return "GET", "/admin/damaged", nil }},
		{name: "notifications", weight: 3, store: false, call: func(s *store, _ *rand.Rand) (string, string, any) { return "GET", "/admin/notifications", nil }},
		{name: "store: config", weight: 5, store: true, call: func(s *store, _ *rand.Rand) (string, string, any) { return "GET", "/storefront/config", nil }},
		{name: "store: home page", weight: 10, store: true, call: func(s *store, _ *rand.Rand) (string, string, any) { return "GET", "/storefront/page?name=home", nil }},
		{name: "store: product list", weight: 20, store: true, call: func(s *store, rng *rand.Rand) (string, string, any) {
			return "GET", fmt.Sprintf("/storefront/products?page=%d&limit=24", 1+rng.IntN(5)), nil
		}},
		{name: "store: product search", weight: 5, store: true, call: func(s *store, rng *rand.Rand) (string, string, any) {
			return "GET", "/storefront/products?q=" + url.QueryEscape(fmt.Sprintf("منتج تجربة %d", 1+rng.IntN(50))), nil
		}},
		{name: "store: one product", weight: 20, store: true, call: func(s *store, rng *rand.Rand) (string, string, any) {
			return "GET", "/storefront/products/" + any1(rng, s.products), nil
		}},
		{name: "store: categories", weight: 5, store: true, call: func(s *store, _ *rand.Rand) (string, string, any) { return "GET", "/storefront/categories", nil }},
	}
	// Every other dashboard page the merchant opens, once each in turn (Meta pages that call Graph are left out).
	for _, p := range []string{"/admin/ads/events", "/admin/ads/links", "/admin/ads/performance", "/admin/ads/sources", "/admin/ads/spend",
		"/admin/carrier-shipments", "/admin/carriers", "/admin/carts", "/admin/carts/recovery", "/admin/carts/stats",
		"/admin/conversations", "/admin/integrations", "/admin/pay-devices",
		"/admin/reports/insights", "/admin/reports/profit", "/admin/returns/carried", "/admin/settings", "/admin/stock/movements",
		"/admin/subscription", "/admin/subscription/payments", "/admin/team/members", "/admin/team/performance",
		"/admin/transfers/incoming", "/admin/webhooks", "/admin/webhooks/deliveries", "/admin/whatsapp/messages", "/auth/me"} {
		eps = append(eps, endpoint{name: "page " + p, weight: 1, call: func(*store, *rand.Rand) (string, string, any) { return "GET", p, nil }})
	}
	if writes {
		eps = append(eps, endpoint{name: "store: new cart (write)", weight: 8, store: true, call: func(s *store, rng *rand.Rand) (string, string, any) {
			i := rng.IntN(max(1, len(s.products)))
			item := map[string]any{"productId": pickAt(s.products, i), "variantId": pickAt(s.variants, i), "quantity": 1}
			return "POST", "/storefront/carts", map[string]any{"items": []any{item}}
		}})
		// The customer's whole order: a cart, then checkout (order engine, stock, numbers, outbox).
		eps = append(eps, endpoint{name: "store: order (cart + checkout)", weight: 4, store: true, flow: func(c *http.Client, base string, s *store, rng *rand.Rand) (int, time.Duration, string) {
			i := rng.IntN(max(1, len(s.products)))
			item := map[string]any{"productId": pickAt(s.products, i), "variantId": pickAt(s.variants, i), "quantity": 1}
			code, t1, msg, b := send(c, base, "POST", "/storefront/carts", map[string]any{"items": []any{item}}, s, true, rng)
			if code != http.StatusCreated {
				return code, t1, "cart: " + msg
			}
			var cart struct {
				ID   string `json:"id"`
				Data struct {
					ID string `json:"id"`
				} `json:"data"`
			}
			_ = json.Unmarshal(b, &cart)
			in := map[string]any{"customerName": "عميل ضغط", "customerPhone": fmt.Sprintf("010%08d", rng.IntN(100000000)),
				"governorate": "القاهرة", "address": fmt.Sprintf("شارع تجربة %d", rng.IntN(1000000)), "payment": "cod"}
			code, t2, msg, _ := send(c, base, "POST", "/storefront/carts/"+cmp.Or(cart.ID, cart.Data.ID)+"/checkout", in, s, true, rng)
			return code, t1 + t2, msg
		}})
		// The merchant moves orders through the engine while customers order: confirm a new order.
		eps = append(eps, endpoint{name: "order: confirm (engine write)", weight: 3, flow: func(c *http.Client, base string, s *store, rng *rand.Rand) (int, time.Duration, string) {
			id := s.takeNew()
			if id == "" {
				return 0, 0, "no new orders left"
			}
			code, took, msg, _ := send(c, base, "POST", "/admin/orders/"+id+"/actions/confirm", map[string]any{}, s, false, rng)
			return code, took, msg
		}})
		// The merchant types an order in the dashboard (pricing, customer, stock, number).
		// Only keyed stores have a shipping company (setUpCheckout), so it runs as a store request.
		eps = append(eps, endpoint{name: "order: manual create (write)", weight: 2, store: true, flow: func(c *http.Client, base string, s *store, rng *rand.Rand) (int, time.Duration, string) {
			p := 1 + rng.IntN(19) // products 1..19 are published (seed.sql: every 20th is a draft)
			in := map[string]any{"customerName": "عميل يدوي", "customerPhone": fmt.Sprintf("012%08d", rng.IntN(100000000)),
				"customerGovernorate": "الجيزة", "customerAddress": "شارع تجربة 2", "paymentPlan": "cod", "carrier": s.shipping,
				"items": []any{map[string]any{"name": fmt.Sprintf("منتج تجربة %d", p), "variant": "مقاس M", "quantity": 1}}}
			code, took, msg, _ := send(c, base, "POST", "/admin/orders", in, s, false, rng)
			return code, took, msg
		}})
		// Sign-in: bcrypt and the limiter, each from its own address.
		eps = append(eps, endpoint{name: "auth: sign in", weight: 1, store: true, call: func(s *store, _ *rand.Rand) (string, string, any) {
			return "POST", "/auth/login", map[string]any{"phone": s.phone, "password": "LoadTest-Pass-123"}
		}})
		// The WhatsApp confirmation of a new order: queued in the outbox through the engine.
		eps = append(eps, endpoint{name: "order: send confirmation (outbox)", weight: 2, store: true, flow: func(c *http.Client, base string, s *store, rng *rand.Rand) (int, time.Duration, string) {
			id := s.takeNew()
			if id == "" {
				return 0, 0, "no new orders left"
			}
			code, took, msg, _ := send(c, base, "POST", "/admin/orders/"+id+"/actions/send_confirmation", map[string]any{}, s, false, rng)
			return code, took, msg
		}})
		// A transfer message from the CoCo Pay phone (same handler as the device; matched to waiting orders).
		eps = append(eps, endpoint{name: "pay: incoming transfer", weight: 3, call: func(s *store, rng *rand.Rand) (string, string, any) {
			return "POST", "/admin/transfers/incoming", map[string]any{"channel": "vodafone_cash", "amount": 100 + rng.IntN(900),
				"reference": fmt.Sprintf("LT%010d", rng.Int64N(1e10)), "from": "VF-Cash", "receivedAt": time.Now().UTC().Format(time.RFC3339),
				"senderPhone": fmt.Sprintf("010%08d", rng.IntN(100000000))}
		}})
		// A shipping company's status push (Bosta), with the store's derived hook secret (carriers/hooks.go).
		appSecret := os.Getenv("APP_SECRET")
		eps = append(eps, endpoint{name: "carrier: Bosta push", weight: 3, flow: func(c *http.Client, base string, s *store, rng *rand.Rand) (int, time.Duration, string) {
			m := hmac.New(sha256.New, []byte(appSecret))
			m.Write([]byte("carrier-hook|bosta|" + s.id))
			body := fmt.Appendf(nil, `{"trackingNumber":"LT%09d","state":24,"numberOfAttempts":0}`, rng.IntN(1000000000))
			req, _ := http.NewRequest("POST", base+"/carrier-hooks/bosta/"+s.id, bytes.NewReader(body))
			req.Header.Set("Content-Type", "application/json")
			req.Header.Set("Authorization", "Bearer "+hex.EncodeToString(m.Sum(nil)))
			start := time.Now()
			res, err := c.Do(req)
			if err != nil {
				return 0, time.Since(start), err.Error()
			}
			b, _ := io.ReadAll(res.Body)
			res.Body.Close()
			return res.StatusCode, time.Since(start), strings.TrimSpace(string(b))
		}})
		// Meta's webhook during a burst of customer messages: signed with the test app secret.
		if metaSecret := os.Getenv("META_APP_SECRET"); metaSecret != "" {
			eps = append(eps, endpoint{name: "meta: webhook (signed)", weight: 4, flow: func(c *http.Client, base string, _ *store, rng *rand.Rand) (int, time.Duration, string) {
				body := fmt.Appendf(nil, `{"object":"whatsapp_business_account","entry":[{"id":"load","changes":[{"field":"messages","value":{"metadata":{"phone_number_id":"load-%d"},"messages":[{"from":"2010%08d","id":"wamid.load%d","type":"text","text":{"body":"تمام"}}]}}]}]}`,
					rng.IntN(1000), rng.IntN(100000000), rng.Int64())
				mac := hmac.New(sha256.New, []byte(metaSecret))
				mac.Write(body)
				req, _ := http.NewRequest("POST", base+"/webhooks/meta", bytes.NewReader(body))
				req.Header.Set("Content-Type", "application/json")
				req.Header.Set("X-Hub-Signature-256", "sha256="+hex.EncodeToString(mac.Sum(nil)))
				start := time.Now()
				res, err := c.Do(req)
				if err != nil {
					return 0, time.Since(start), err.Error()
				}
				_, _ = io.Copy(io.Discard, res.Body)
				res.Body.Close()
				return res.StatusCode, time.Since(start), ""
			}})
		}
	}
	return eps
}

func pickAt(list []string, i int) string {
	if i < len(list) {
		return list[i]
	}
	return ""
}

func loadStores(ctx context.Context, dbURL, secret string) ([]*store, error) {
	pool, err := pgxpool.New(ctx, dbURL)
	if err != nil {
		return nil, err
	}
	defer pool.Close()
	rows, err := pool.Query(ctx, `SELECT t.id::text, t.slug, u.id::text, COALESCE(u.phone, ''), (SELECT count(*) FROM orders o WHERE o.tenant_id = t.id)
		FROM tenants t JOIN users u ON u.tenant_id = t.id AND u.role = 'owner' ORDER BY 5 DESC`)
	if err != nil {
		return nil, err
	}
	var out []*store
	for rows.Next() {
		s := &store{}
		if err := rows.Scan(&s.id, &s.slug, &s.user, &s.phone, &s.orderCount); err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("no stores")
	}
	bigCut := out[0].orderCount / 2
	now := time.Now()
	for _, s := range out {
		s.big = s.orderCount >= bigCut && s.orderCount > 10000
		s.token, err = auth.SignJWT(secret, auth.Claims{UserID: s.user, TenantID: s.id, Role: "owner", Name: "load"}, 24*time.Hour, now)
		if err != nil {
			return nil, err
		}
		sample := 20
		if s.big {
			sample = 2000
		}
		if s.orders, err = column(ctx, pool, `SELECT id::text FROM orders WHERE tenant_id = $1 ORDER BY random() LIMIT $2`, s.id, sample); err != nil {
			return nil, err
		}
		if s.newOrders, err = column(ctx, pool, `SELECT id::text FROM orders WHERE tenant_id = $1 AND delivery_status = 'new' AND transfer IS NULL LIMIT $2`, s.id, sample); err != nil {
			return nil, err
		}
		if s.phones, err = column(ctx, pool, `SELECT phone FROM customers WHERE tenant_id = $1 ORDER BY random() LIMIT $2`, s.id, sample); err != nil {
			return nil, err
		}
		rs, err := pool.Query(ctx, `SELECT p.id::text, min(v.id::text) FROM products p JOIN product_variants v ON v.product_id = p.id
			WHERE p.tenant_id = $1 AND p.status = 'published' GROUP BY p.id LIMIT 200`, s.id)
		if err != nil {
			return nil, err
		}
		for rs.Next() {
			var p, v string
			if err := rs.Scan(&p, &v); err != nil {
				return nil, err
			}
			s.products = append(s.products, p)
			s.variants = append(s.variants, v)
		}
		rs.Close()
		if err := rs.Err(); err != nil {
			return nil, err
		}
	}
	return out, nil
}

// column reads one string column of a store's rows; a failed read is returned, never swallowed
// into an empty sample that would quietly skew the whole run.
func column(ctx context.Context, pool *pgxpool.Pool, q, tid string, n int) ([]string, error) {
	rows, err := pool.Query(ctx, q, tid, n)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var v string
		if err := rows.Scan(&v); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

// giveKeys makes a secret store key for the first n stores (the biggest first) through the API.
func giveKeys(c *http.Client, base string, stores []*store, n int) []*store {
	var out []*store
	for i, s := range stores {
		if i >= n {
			break
		}
		b, _ := json.Marshal(map[string]string{"name": "load test"})
		req, _ := http.NewRequest("POST", base+"/admin/store-connection/secret-keys", bytes.NewReader(b))
		req.Header.Set("Authorization", "Bearer "+s.token)
		req.Header.Set("Content-Type", "application/json")
		res, err := c.Do(req)
		if err != nil {
			fmt.Println("store key:", err)
			continue
		}
		var body struct {
			Secret string `json:"secret"`
		}
		raw, _ := io.ReadAll(res.Body)
		res.Body.Close()
		if json.Unmarshal(raw, &body) != nil || body.Secret == "" {
			fmt.Println("store key:", res.StatusCode, strings.TrimSpace(string(raw)))
			continue
		}
		s.key = body.Secret
		setUpCheckout(c, base, s)
		out = append(out, s)
	}
	return out
}

// setUpCheckout gives a store what a customer's order needs, as a merchant would in the dashboard:
// cash on delivery and a shipping company that ships to Cairo.
func setUpCheckout(c *http.Client, base string, s *store) {
	rng := rand.New(rand.NewPCG(1, 1))
	if code, _, msg, _ := send(c, base, "POST", "/admin/integrations/cod/install", map[string]any{"kind": "payment", "name": "الدفع عند الاستلام", "settings": map[string]any{}}, s, false, rng); code >= 300 {
		fmt.Println("cod:", code, msg)
	}
	if code, _, msg, _ := send(c, base, "PUT", "/admin/integrations/cod/settings", map[string]any{"enabled": true, "settings": map[string]any{}}, s, false, rng); code >= 300 {
		fmt.Println("cod on:", code, msg)
	}
	// A later phase reuses the company the first phase added (a second one for the same areas is refused).
	if _, _, _, b := send(c, base, "GET", "/admin/integrations?kind=shipping", nil, s, false, rng); b != nil {
		var list struct {
			Data []struct {
				ID   string `json:"id"`
				Name string `json:"name"`
			} `json:"data"`
		}
		if json.Unmarshal(b, &list) == nil {
			for _, it := range list.Data {
				if it.Name == "شحن تجربة" {
					s.shipping = it.ID
					return
				}
			}
		}
	}
	code, _, msg, b := send(c, base, "POST", "/admin/integrations/shipping", map[string]any{"name": "شحن تجربة"}, s, false, rng)
	var created struct {
		Data struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	if code != http.StatusCreated || json.Unmarshal(b, &created) != nil {
		fmt.Println("shipping:", code, msg)
		return
	}
	s.shipping = created.Data.ID
	rates := map[string]any{"القاهرة": map[string]any{"ships": true, "areas": []any{}, "price": 50},
		"الجيزة": map[string]any{"ships": true, "areas": []any{}, "price": 50}}
	if code, _, msg, _ := send(c, base, "PUT", "/admin/integrations/"+created.Data.ID+"/settings",
		map[string]any{"enabled": true, "settings": map[string]any{"rates": rates}}, s, false, rng); code >= 300 {
		fmt.Println("shipping rates:", code, msg)
	}
}

func report(eps []endpoint, stats map[string]*stat, dur time.Duration, total int64) {
	pct := func(d []time.Duration, p float64) time.Duration {
		if len(d) == 0 {
			return 0
		}
		return d[min(len(d)-1, int(float64(len(d))*p))]
	}
	ms := func(d time.Duration) string { return fmt.Sprintf("%.0f", float64(d.Microseconds())/1000) }
	fmt.Printf("\n%-34s %8s %7s %7s %7s %7s %7s %7s\n", "endpoint", "count", "errors", "rps", "p50ms", "p95ms", "p99ms", "maxms")
	var errs int
	var all []time.Duration
	for _, e := range eps {
		st := stats[e.name]
		if len(st.took) == 0 {
			continue
		}
		sort.Slice(st.took, func(i, j int) bool { return st.took[i] < st.took[j] })
		all = append(all, st.took...)
		errs += st.errors
		fmt.Printf("%-34s %8d %7d %7.1f %7s %7s %7s %7s\n", e.name, len(st.took), st.errors, float64(len(st.took))/dur.Seconds(),
			ms(pct(st.took, .5)), ms(pct(st.took, .95)), ms(pct(st.took, .99)), ms(st.took[len(st.took)-1]))
	}
	sort.Slice(all, func(i, j int) bool { return all[i] < all[j] })
	fmt.Printf("%-34s %8d %7d %7.1f %7s %7s %7s\n", "ALL", total, errs, float64(total)/dur.Seconds(), ms(pct(all, .5)), ms(pct(all, .95)), ms(pct(all, .99)))
	for _, e := range eps {
		if st := stats[e.name]; st.sample != "" {
			codes, _ := json.Marshal(st.codes)
			fmt.Printf("errors %-27s %s  first: %s\n", e.name, codes, st.sample)
		}
	}
}

// loopbackTarget reports whether a target address is this machine. A malformed address is
// refused, never dereferenced.
func loopbackTarget(target string) bool {
	u, err := url.Parse(target)
	if err != nil || u == nil || u.Hostname() == "" {
		return false
	}
	if u.Hostname() == "localhost" {
		return true
	}
	ip := net.ParseIP(u.Hostname())
	return ip != nil && ip.IsLoopback()
}
