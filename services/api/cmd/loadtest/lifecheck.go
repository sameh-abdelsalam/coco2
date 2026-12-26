package main

import (
	"context"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// before is what the test stores held when the day began.
type before struct {
	stores   []string
	stock    map[string]int // variant -> pieces
	movement int64          // the last stock movement
	drift    map[string]int // tab counters minus real orders: the seed writes no counters
}

const driftSQL = `SELECT tenant_id::text || ' ' || status_view, SUM(n)::int FROM (
		SELECT tenant_id, status_view, n FROM order_tab_counts WHERE tenant_id = ANY($1::uuid[])
		UNION ALL SELECT tenant_id, status_view, -1 FROM orders WHERE tenant_id = ANY($1::uuid[])) x GROUP BY 1`

func intMap(ctx context.Context, pool *pgxpool.Pool, q string, args ...any) (map[string]int, error) {
	rows, err := pool.Query(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	out := map[string]int{}
	var k string
	var n int
	_, err = pgx.ForEachRow(rows, []any{&k, &n}, func() error { out[k] = n; return nil })
	return out, err
}

func snapshot(ctx context.Context, dbURL string, stores []*store) (before, error) {
	b := before{}
	for _, s := range stores {
		b.stores = append(b.stores, s.id)
	}
	pool, err := pgxpool.New(ctx, dbURL)
	if err != nil {
		return b, err
	}
	defer pool.Close()
	if b.stock, err = intMap(ctx, pool, `SELECT id::text, stock FROM product_variants WHERE tenant_id = ANY($1::uuid[])`, b.stores); err != nil {
		return b, err
	}
	if b.drift, err = intMap(ctx, pool, driftSQL, b.stores); err != nil {
		return b, err
	}
	return b, pool.QueryRow(ctx, `SELECT COALESCE(MAX(id), 0) FROM stock_movements`).Scan(&b.movement)
}

// lifeCheck compares every order, piece and pound in the database with what buyers and merchants
// were told, and prints what does not add up.
func lifeCheck(ctx context.Context, dbURL string, was before, told *acks, began time.Time) bool {
	pool, err := pgxpool.New(ctx, dbURL)
	if err != nil {
		fmt.Println("check:", err)
		return false
	}
	defer pool.Close()
	ok := true
	say := func(name string, wrong []string) {
		word := "ok"
		if len(wrong) > 0 {
			word, ok = fmt.Sprintf("WRONG %d", len(wrong)), false
		}
		fmt.Printf("%-66s %s\n", name, word)
		for _, w := range wrong[:min(len(wrong), 10)] {
			fmt.Println("    ", w)
		}
	}
	list := func(q string, args ...any) []string {
		rows, err := pool.Query(ctx, q, args...)
		if err != nil {
			return []string{"check failed: " + err.Error()}
		}
		out, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			return []string{"check failed: " + err.Error()}
		}
		return out
	}
	// The worker finishes what is queued before it is counted as stuck.
	for range 60 {
		if len(list(waitingSQL, was.stores, began)) == 0 {
			break
		}
		time.Sleep(5 * time.Second)
	}

	fmt.Printf("\norders buyers were told are placed: %d\n", len(told.orders))
	type saved struct {
		status, phone, cart string
		total               int64
	}
	have := map[string]saved{}
	rows, err := pool.Query(ctx, `SELECT o.tenant_id::text || ' ' || o.order_number, o.delivery_status, o.customer_phone, COALESCE(c.id::text, ''), o.total_piasters
		FROM orders o LEFT JOIN storefront_carts c ON c.tenant_id = o.tenant_id AND c.order_id = o.id
		WHERE o.tenant_id = ANY($1::uuid[]) AND o.created_at >= $2`, was.stores, began.Add(-time.Minute))
	if err != nil {
		fmt.Println("check:", err)
		return false
	}
	var key string
	var o saved
	if _, err := pgx.ForEachRow(rows, []any{&key, &o.status, &o.phone, &o.cart, &o.total}, func() error { have[key] = o; return nil }); err != nil {
		fmt.Println("check:", err)
		return false
	}
	var lost, changed, undone []string
	after := map[string]string{"confirm": "confirmed", "process": "processing", "ship": "shipped", "deliver": "delivered", "cancel": "cancelled_before_ship"}
	for key, t := range told.orders {
		got, found := have[key]
		switch {
		case !found:
			lost = append(lost, key)
			continue
		case got.phone != t.phone || got.cart != t.cart || got.total != int64(t.total*100+0.5):
			changed = append(changed, fmt.Sprintf("%s: told %.2f for %s, saved %.2f for %s", key, t.total, t.phone, float64(got.total)/100, got.phone))
		}
		if t.step != "" && !t.unsure && got.status != after[t.step] {
			undone = append(undone, fmt.Sprintf("%s: %s was done, the order is %s", key, t.step, got.status))
		}
	}
	say("no order lost after the buyer was told it is placed", lost)
	say("every order has the buyer, cart and total the buyer saw", changed)
	say("every step the merchant was told is done is done", undone)
	say("nobody was told two different things", told.wrong)
	say("one order for each buyer, however often they pressed", list(`SELECT tenant_id::text || ' ' || customer_phone || ' x' || count(*) FROM orders
		WHERE tenant_id = ANY($1::uuid[]) AND created_at >= $2 AND channel = 'store' GROUP BY tenant_id, customer_phone HAVING count(*) > 1`, was.stores, began))
	say("no order number given twice", list(`SELECT tenant_id::text || ' ' || order_number FROM orders WHERE tenant_id = ANY($1::uuid[])
		GROUP BY tenant_id, order_number HAVING count(*) > 1`, was.stores))
	say("every order has its lines and its history", list(`SELECT o.tenant_id::text || ' ' || o.order_number FROM orders o WHERE o.tenant_id = ANY($1::uuid[]) AND o.created_at >= $2
		AND (NOT EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id) OR NOT EXISTS (SELECT 1 FROM order_history h WHERE h.order_id = o.id))`, was.stores, began))

	now, err := intMap(ctx, pool, `SELECT id::text, stock FROM product_variants WHERE tenant_id = ANY($1::uuid[])`, was.stores)
	if err != nil {
		now = nil
	}
	moved, err2 := intMap(ctx, pool, `SELECT variant_id::text, SUM(change)::int FROM stock_movements WHERE tenant_id = ANY($1::uuid[]) AND id > $2 AND variant_id IS NOT NULL GROUP BY 1`, was.stores, was.movement)
	var stock []string
	if err != nil || err2 != nil {
		stock = append(stock, fmt.Sprint("check failed: ", err, err2))
	}
	for id, had := range was.stock {
		if now != nil && (now[id] != had+moved[id] || now[id] < 0) {
			stock = append(stock, fmt.Sprintf("%s: had %d, moved %d, has %d", id, had, moved[id], now[id]))
		}
	}
	say("stock now = stock before + every movement", stock)
	// Each order holds its pieces once while it is open, and gives them all back when cancelled.
	say("each order took exactly its own pieces from the stock", list(`SELECT o.tenant_id::text || ' ' || o.order_number || ' ' || o.delivery_status || ' wants ' || i.qty || ' took ' || COALESCE(m.took, 0)
		FROM orders o
		JOIN LATERAL (SELECT SUM(quantity)::int AS qty FROM order_items WHERE order_id = o.id) i ON true
		LEFT JOIN LATERAL (SELECT -SUM(change)::int AS took FROM stock_movements WHERE tenant_id = o.tenant_id AND reference = o.order_number AND id > $3) m ON true
		WHERE o.tenant_id = ANY($1::uuid[]) AND o.created_at >= $2 AND COALESCE(m.took, 0) <>
			CASE WHEN o.delivery_status IN ('confirmed', 'processing', 'shipped', 'delivered') THEN i.qty ELSE 0 END`, was.stores, began, was.movement))
	// Every order here is cash on delivery: its whole amount once delivered, nothing before.
	say("a delivered order received its whole amount, the others nothing", list(`SELECT o.tenant_id::text || ' ' || o.order_number || ' ' || o.delivery_status || ' total ' || o.total_piasters || ' ledger ' || COALESCE(l.got, 0)
		FROM orders o LEFT JOIN LATERAL (SELECT SUM(CASE WHEN kind = 'refund' THEN -amount_piasters WHEN kind IN ('transfer', 'cod_collected') THEN amount_piasters ELSE 0 END)::bigint AS got
			FROM order_money_ledger WHERE tenant_id = o.tenant_id AND order_id = o.id) l ON true
		WHERE o.tenant_id = ANY($1::uuid[]) AND o.created_at >= $2 AND COALESCE(l.got, 0) <> CASE WHEN o.delivery_status = 'delivered' THEN o.total_piasters ELSE 0 END`, was.stores, began))
	say("one cash line for each delivered order", list(`SELECT o.tenant_id::text || ' ' || o.order_number || ' lines ' || (SELECT count(*) FROM collections c WHERE c.order_id = o.id)
		FROM orders o WHERE o.tenant_id = ANY($1::uuid[]) AND o.created_at >= $2 AND o.delivery_status = 'delivered'
		AND (SELECT count(*) FROM collections c WHERE c.order_id = o.id) <> 1`, was.stores, began))
	say("no buyer got the confirmation message twice", list(`SELECT tenant_id::text || ' order ' || order_id || ' x' || count(*) FROM whatsapp_outbox
		WHERE tenant_id = ANY($1::uuid[]) AND created_at >= $2 AND kind = 'confirmation' GROUP BY tenant_id, order_id HAVING count(*) > 1`, was.stores, began))
	say("no message left waiting", list(waitingSQL, was.stores, began))
	say("no message failed", list(`SELECT tenant_id::text || ' ' || kind || ' ' || error FROM whatsapp_outbox
		WHERE tenant_id = ANY($1::uuid[]) AND created_at >= $2 AND status = 'failed'`, was.stores, began))
	drift, err := intMap(ctx, pool, driftSQL, was.stores)
	var tabs []string
	if err != nil {
		tabs = append(tabs, "check failed: "+err.Error())
	}
	for k, n := range drift {
		if n != was.drift[k] {
			tabs = append(tabs, fmt.Sprintf("%s: off by %d", k, n-was.drift[k]))
		}
	}
	say("the numbers on the orders tabs are the real numbers", tabs)
	return ok
}

const waitingSQL = `SELECT tenant_id::text || ' ' || kind || ' ' || status || ' ' || error FROM whatsapp_outbox
	WHERE tenant_id = ANY($1::uuid[]) AND created_at >= $2 AND status IN ('queued', 'handed')`

// twice says how many messages reached a phone more than once. It never fails the run: when Meta
// took a message and its answer was lost, sending it again is the only way to be sure it went.
func twice(file string) {
	b, err := os.ReadFile(file) // #nosec G304 -- the tester's own file
	if err != nil {
		return
	}
	n := map[string]int{}
	all, again := 0, 0
	for _, line := range strings.Split(strings.TrimSpace(string(b)), "\n") {
		all++
		if n[line]++; n[line] > 1 {
			again++
		}
	}
	fmt.Printf("messages Meta's stand-in received: %d, the same one again: %d\n", all, again)
}
