// Command loadtest sends many requests at once to a koko API filled by tools/loadtest/seed.sql and
// reports how fast each endpoint answers (owner, 2026-11-30). It is a test tool only: it signs
// owner tokens with the test server's APP_SECRET and must never be pointed at the live platform.
//
//	APP_SECRET=... loadtest -db postgres://postgres@127.0.0.1:5440/koko_load -c 200 -d 60s
package main

import (
	"bytes"
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"math/rand/v2"
	"net/http"
	"net/url"
	"os"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"koko/services/api/internal/auth"
)

type store struct {
	id, user, token, key string
	big                  bool
	orders, phones       []string
	products, variants   []string
	orderCount           int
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
}

func main() {
	base := flag.String("base", "http://127.0.0.1:8095/api/v1", "API address")
	dbURL := flag.String("db", "postgres://postgres@127.0.0.1:5440/koko_load?sslmode=disable", "superuser address of the test database (reads ids only)")
	conc := flag.Int("c", 100, "requests in flight at once")
	dur := flag.Duration("d", 60*time.Second, "how long to run")
	mix := flag.String("mix", "all", "admin, store or all")
	storeKeys := flag.Int("keys", 40, "stores that get a store key for store traffic (the big ones first)")
	writes := flag.Bool("writes", true, "include writes (store carts)")
	probe := flag.Bool("probe", false, "time each dashboard endpoint once, one request at a time")
	flag.Parse()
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
	eps := endpoints(*writes)
	if *probe {
		// One request at a time per dashboard endpoint, for the biggest and a small store: the
		// time one merchant waits with nothing else running.
		client.Timeout = 120 * time.Second
		rng := rand.New(rand.NewPCG(1, 2))
		for _, s := range []*store{stores[0], stores[len(stores)-1]} {
			fmt.Printf("\nstore with %d orders\n", s.orderCount)
			for _, e := range eps {
				if e.store {
					continue
				}
				method, path, body := e.call(s, rng)
				code, took, msg := send(client, *base, method, path, body, s, false, rng)
				fmt.Printf("%-34s %4d %8.0f ms %s\n", e.name, code, float64(took.Microseconds())/1000, msg)
			}
		}
		return
	}
	keyed := giveKeys(client, *base, stores, *storeKeys)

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
					s = small[rng.IntN(len(small))]
				}
				method, path, body := e.call(s, rng)
				code, took, msg := send(client, *base, method, path, body, s, e.store, rng)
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
}

func send(c *http.Client, base, method, path string, body any, s *store, storeReq bool, rng *rand.Rand) (int, time.Duration, string) {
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
		return 0, time.Since(start), err.Error()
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
	return res.StatusCode, took, msg
}

func endpoints(writes bool) []endpoint {
	any1 := func(rng *rand.Rand, list []string) string {
		if len(list) == 0 {
			return "none"
		}
		return list[rng.IntN(len(list))]
	}
	eps := []endpoint{
		{"orders: first page", 20, false, func(s *store, _ *rand.Rand) (string, string, any) { return "GET", "/admin/orders?page=1&limit=30", nil }},
		{"orders: needs action tab", 5, false, func(s *store, _ *rand.Rand) (string, string, any) {
			return "GET", "/admin/orders?tab=needs_action&page=1&limit=30", nil
		}},
		{"orders: delivered tab, deep page", 4, false, func(s *store, rng *rand.Rand) (string, string, any) {
			pages := max(1, s.orderCount/60)
			return "GET", fmt.Sprintf("/admin/orders?tab=delivered&page=%d&limit=30", 1+rng.IntN(pages)), nil
		}},
		{"orders: search by phone", 5, false, func(s *store, rng *rand.Rand) (string, string, any) {
			return "GET", "/admin/orders?search=" + url.QueryEscape(any1(rng, s.phones)) + "&page=1&limit=30", nil
		}},
		{"orders: search by name", 3, false, func(s *store, rng *rand.Rand) (string, string, any) {
			return "GET", "/admin/orders?search=" + url.QueryEscape(fmt.Sprintf("عميل تجربة %d", 1+rng.IntN(100))) + "&page=1&limit=30", nil
		}},
		{"orders: this month", 3, false, func(s *store, _ *rand.Rand) (string, string, any) {
			return "GET", "/admin/orders?period=month&page=1&limit=30", nil
		}},
		{"order: one", 10, false, func(s *store, rng *rand.Rand) (string, string, any) {
			return "GET", "/admin/orders/" + any1(rng, s.orders), nil
		}},
		{"customers: first page", 6, false, func(s *store, _ *rand.Rand) (string, string, any) {
			return "GET", "/admin/customers?page=1&limit=30", nil
		}},
		{"customers: search", 3, false, func(s *store, rng *rand.Rand) (string, string, any) {
			return "GET", "/admin/customers?search=" + url.QueryEscape(any1(rng, s.phones)) + "&page=1&limit=30", nil
		}},
		{"attention counters", 8, false, func(s *store, _ *rand.Rand) (string, string, any) { return "GET", "/admin/attention", nil }},
		{"reports: overview", 4, false, func(s *store, _ *rand.Rand) (string, string, any) { return "GET", "/admin/reports/overview", nil }},
		{"reports: money", 2, false, func(s *store, _ *rand.Rand) (string, string, any) { return "GET", "/admin/reports/money", nil }},
		{"products: list", 4, false, func(s *store, _ *rand.Rand) (string, string, any) { return "GET", "/admin/products", nil }},
		{"discounts: list", 2, false, func(s *store, _ *rand.Rand) (string, string, any) { return "GET", "/admin/discounts", nil }},
		{"returns: list", 3, false, func(s *store, _ *rand.Rand) (string, string, any) { return "GET", "/admin/returns", nil }},
		{"collections: list", 3, false, func(s *store, _ *rand.Rand) (string, string, any) { return "GET", "/admin/collections", nil }},
		{"damaged: list", 2, false, func(s *store, _ *rand.Rand) (string, string, any) { return "GET", "/admin/damaged", nil }},
		{"notifications", 3, false, func(s *store, _ *rand.Rand) (string, string, any) { return "GET", "/admin/notifications", nil }},
		{"store: config", 5, true, func(s *store, _ *rand.Rand) (string, string, any) { return "GET", "/storefront/config", nil }},
		{"store: home", 10, true, func(s *store, _ *rand.Rand) (string, string, any) { return "GET", "/storefront/home", nil }},
		{"store: product list", 20, true, func(s *store, rng *rand.Rand) (string, string, any) {
			return "GET", fmt.Sprintf("/storefront/products?page=%d&limit=24", 1+rng.IntN(5)), nil
		}},
		{"store: product search", 5, true, func(s *store, rng *rand.Rand) (string, string, any) {
			return "GET", "/storefront/products?search=" + url.QueryEscape(fmt.Sprintf("منتج تجربة %d", 1+rng.IntN(50))), nil
		}},
		{"store: one product", 20, true, func(s *store, rng *rand.Rand) (string, string, any) {
			return "GET", "/storefront/products/" + any1(rng, s.products), nil
		}},
		{"store: categories", 5, true, func(s *store, _ *rand.Rand) (string, string, any) { return "GET", "/storefront/categories", nil }},
	}
	if writes {
		eps = append(eps, endpoint{"store: new cart (write)", 8, true, func(s *store, rng *rand.Rand) (string, string, any) {
			i := rng.IntN(max(1, len(s.products)))
			item := map[string]any{"productId": pickAt(s.products, i), "variantId": pickAt(s.variants, i), "quantity": 1}
			return "POST", "/storefront/carts", map[string]any{"items": []any{item}}
		}})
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
	rows, err := pool.Query(ctx, `SELECT t.id::text, u.id::text, (SELECT count(*) FROM orders o WHERE o.tenant_id = t.id)
		FROM tenants t JOIN users u ON u.tenant_id = t.id AND u.role = 'owner' ORDER BY 3 DESC`)
	if err != nil {
		return nil, err
	}
	var out []*store
	for rows.Next() {
		s := &store{}
		if err := rows.Scan(&s.id, &s.user, &s.orderCount); err != nil {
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
		out = append(out, s)
	}
	return out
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
