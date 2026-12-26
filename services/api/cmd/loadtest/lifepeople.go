package main

import (
	"context"
	"encoding/json"
	"fmt"
	"math/rand/v2"
	"net/http"
	"net/url"
	"slices"
	"sync"
	"time"
)

// ack is an order a buyer was told is placed, and the last step the merchant was told is done.
type ack struct {
	store, cart, number, phone string
	total                      float64
	step                       string // "" | confirm | process | ship | deliver | cancel
	unsure                     bool   // the answer to a later step was lost: it may or may not be done
}

type acks struct {
	mu     sync.Mutex
	orders map[string]ack // by store and number
	wait   map[string][]string
	wrong  []string // contradictions people met on the spot
}

func (a *acks) count() int {
	a.mu.Lock()
	defer a.mu.Unlock()
	return len(a.orders)
}

func (a *acks) placed(o ack) {
	a.mu.Lock()
	defer a.mu.Unlock()
	key := o.store + " " + o.number
	if was, ok := a.orders[key]; ok && was.cart != o.cart {
		a.wrong = append(a.wrong, fmt.Sprintf("two carts were told the same order number %s", key))
	}
	a.orders[key] = o
	if a.wait == nil {
		a.wait = map[string][]string{}
	}
	a.wait[o.store] = append(a.wait[o.store], o.number)
}

// next is a new order for the store's merchant to work on.
func (a *acks) next(store string) (string, bool) {
	a.mu.Lock()
	defer a.mu.Unlock()
	q := a.wait[store]
	if len(q) == 0 {
		return "", false
	}
	a.wait[store] = q[1:]
	return q[0], true
}

func (a *acks) moved(store, number, step string, unsure bool) {
	a.mu.Lock()
	defer a.mu.Unlock()
	o := a.orders[store+" "+number]
	if unsure {
		o.unsure = true
	} else {
		o.step = step
	}
	a.orders[store+" "+number] = o
}

func (a *acks) contradiction(format string, args ...any) {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.wrong = append(a.wrong, fmt.Sprintf(format, args...))
}

// buyer is one visit: the home page, a few products, sometimes a cart, sometimes an order.
func (l *life) buyer(ctx context.Context, rng *rand.Rand, s *store) {
	agent := fmt.Sprintf("Mozilla/5.0 (Linux; Android %d) life/%d", 10+rng.IntN(6), rng.IntN(1e6))
	p := l.newPerson(rng, true, http.Header{"User-Agent": {agent}})
	defer p.leave()
	code, b := p.ask(ctx, "store: open", "GET", "/stores/"+s.slug, nil)
	var found struct {
		PublicKey string `json:"publicKey"`
	}
	if code != http.StatusOK || json.Unmarshal(b, &found) != nil {
		p.think(ctx, 2*time.Second, 6*time.Second)
		return
	}
	p.header.Set("X-Store-Key", found.PublicKey)

	visit, leave := context.WithCancel(ctx)
	defer leave()
	go p.follow(visit, "/storefront/live?key="+url.QueryEscape(found.PublicKey))
	// The page reads its parts together, as the browser does.
	var wg sync.WaitGroup
	for _, path := range []string{"/storefront/config", "/storefront/categories", "/storefront/products?page=1&limit=24"} {
		wg.Go(func() { p.ask(visit, "store: page part", "GET", path, nil) })
	}
	wg.Wait()

	var items []map[string]any
	for range 1 + rng.IntN(4) {
		if !p.think(visit, 2*time.Second, 9*time.Second) {
			return
		}
		switch rng.IntN(6) {
		case 0:
			p.ask(visit, "store: next page", "GET", fmt.Sprintf("/storefront/products?page=%d&limit=24", 2+rng.IntN(3)), nil)
			continue
		case 1:
			p.ask(visit, "store: search", "GET", "/storefront/products?q="+url.QueryEscape(fmt.Sprintf("تجربة %d", 1+rng.IntN(50))), nil)
			continue
		}
		if len(s.products) == 0 {
			return
		}
		i := rng.IntN(len(s.products))
		if s.big && rng.IntN(2) == 0 {
			i = rng.IntN(min(5, len(s.products))) // the products of the ad: many buyers on few pieces
		}
		if code, _ := p.ask(visit, "store: product", "GET", "/storefront/products/"+s.products[i], nil); code == http.StatusOK {
			items = append(items, map[string]any{"productId": s.products[i], "variantId": s.variants[i], "quantity": 1 + rng.IntN(2)})
		}
	}
	if len(items) == 0 || rng.IntN(100) >= 40 {
		return
	}
	cart, ok := p.fillCart(visit, items[:1+rng.IntN(len(items))])
	if !ok || rng.IntN(100) >= 65 { // a third of the carts are left there
		return
	}
	phone := fmt.Sprintf("010%08d", 20000000+l.phones.Add(1)) // each buyer once: a second order of a phone is a fault
	if !p.think(visit, 16*time.Second, 40*time.Second) {      // writing the name, phone and address
		return
	}
	p.order(visit, s, cart, phone)
}

func (p *person) fillCart(ctx context.Context, items []map[string]any) (string, bool) {
	var cart struct {
		ID string `json:"id"`
	}
	for range 4 { // presses again when it failed
		if code, b := p.ask(ctx, "store: add to cart", "POST", "/storefront/carts", map[string]any{"items": items}); code == http.StatusCreated {
			_ = json.Unmarshal(b, &cart)
			break
		}
		if !p.think(ctx, 2*time.Second, 5*time.Second) {
			return "", false
		}
	}
	if cart.ID == "" || !p.think(ctx, 2*time.Second, 8*time.Second) {
		return "", false
	}
	p.ask(ctx, "store: choose governorate", "PATCH", "/storefront/carts/"+cart.ID, map[string]any{"governorate": "القاهرة", "payment": "cod"})
	return cart.ID, true
}

type placed struct {
	Number string  `json:"orderNumber"`
	Total  float64 `json:"total"`
}

// order presses the order button until an answer comes: some press twice, some lose the connection
// just after pressing. Whatever they do, it is one order.
func (p *person) order(ctx context.Context, s *store, cart, phone string) {
	path := "/storefront/carts/" + cart + "/checkout"
	in := map[string]any{"customerName": "عميل " + phone[5:], "customerPhone": phone, "governorate": "القاهرة",
		"address": fmt.Sprintf("شارع %d عمارة %d الدور %d", p.rng.IntN(900), p.rng.IntN(200), p.rng.IntN(12)), "payment": "cod"}
	switch p.rng.IntN(10) {
	case 0: // the phone lost its signal: the order may be placed, the buyer does not know
		cut, drop := context.WithTimeout(ctx, time.Duration(5+p.rng.IntN(120))*time.Millisecond)
		_, _, _, _ = p.once(cut, "POST", path, in)
		drop()
		if !p.think(ctx, 2*time.Second, 6*time.Second) {
			return
		}
	case 1: // two quick taps
		go func() { _, _, _, _ = p.once(ctx, "POST", path, in) }()
	}
	var got placed
	for range 15 {
		code, b := p.ask(ctx, "store: place order", "POST", path, in)
		if code == http.StatusCreated && json.Unmarshal(b, &got) == nil && got.Number != "" {
			break
		}
		if (code >= 400 && code < 500) || !p.think(ctx, 3*time.Second, 6*time.Second) { // sold out meanwhile
			return
		}
	}
	if got.Number == "" {
		return
	}
	// The page opened once more (back, then order again) answers the same order.
	if p.rng.IntN(10) == 0 {
		var again placed
		if code, b := p.ask(ctx, "store: place order", "POST", path, in); code == http.StatusCreated && json.Unmarshal(b, &again) == nil && again != got {
			p.l.acks.contradiction("cart %s got %v then %v", cart, got, again)
		}
	}
	p.l.acks.placed(ack{store: s.id, cart: cart, number: got.Number, phone: phone, total: got.Total})
	if code, b := p.ask(ctx, "store: order page", "GET", "/storefront/orders/"+url.PathEscape(got.Number)+"?phone="+phone, nil); code >= 400 && code < 500 {
		p.l.acks.contradiction("order %s was placed but its page answers %d %s", got.Number, code, b[:min(len(b), 120)])
	}
	p.think(ctx, 3*time.Second, 15*time.Second)
}

// merchant keeps the dashboard open and moves the store's new orders through their life.
func (l *life) merchant(ctx context.Context, s *store) {
	rng := rand.New(rand.NewPCG(uint64(len(s.orders)), uint64(time.Now().UnixNano())))
	p := l.newPerson(rng, false, http.Header{"Authorization": {"Bearer " + s.token}, "X-Coco-Client": {"dashboard"}})
	defer p.leave()
	go p.follow(ctx, "/events")
	for _, path := range []string{"/auth/me", "/admin/settings", "/admin/attention", "/admin/notifications", "/admin/orders?page=1&limit=30"} {
		p.ask(ctx, "dashboard: open", "GET", path, nil)
	}
	pages := []string{"/admin/orders?page=1&limit=30", "/admin/orders?page=1&limit=30", "/admin/attention", "/admin/notifications",
		"/admin/customers?page=1&limit=30", "/admin/products", "/admin/carts", "/admin/reports/overview", "/admin/stock/movements", "/admin/collections"}
	for p.think(ctx, time.Second, 5*time.Second) {
		number, ok := l.acks.next(s.id)
		if !ok || rng.IntN(4) == 0 {
			path := pages[rng.IntN(len(pages))]
			p.ask(ctx, "page "+path, "GET", path, nil)
		}
		if ok {
			p.handle(ctx, s, number)
		}
	}
}

type row struct {
	ID     string `json:"id"`
	Number string `json:"orderNumber"`
}

type move struct {
	name string
	body map[string]any
}

// handle finds an order and takes it to its end, as far as the platform allows each step.
func (p *person) handle(ctx context.Context, s *store, number string) {
	code, b := p.ask(ctx, "dashboard: find order", "GET", "/admin/orders?search="+url.QueryEscape(number)+"&page=1&limit=30", nil)
	if code != http.StatusOK {
		return
	}
	var list struct {
		Orders []row `json:"orders"`
	}
	if json.Unmarshal(b, &list) != nil {
		return
	}
	i := slices.IndexFunc(list.Orders, func(r row) bool { return r.Number == number })
	if i < 0 {
		p.l.acks.contradiction("the buyer was told %s, the merchant does not find it", number)
		return
	}
	steps := []move{
		{"confirm", map[string]any{"channel": "manual"}},
		{"process", map[string]any{}},
		{"ship", map[string]any{"carrier": s.shipping, "carrierLabel": "شحن تجربة", "trackingNumber": "LIFE-" + number}},
		{"deliver", map[string]any{}},
	}
	switch p.rng.IntN(10) {
	case 0:
		steps = steps[:1]
	case 1:
		steps = append(steps[:1:1], move{"cancel", map[string]any{"reason": "طلب العميل الإلغاء"}})
	}
	for _, st := range steps {
		if !p.think(ctx, 300*time.Millisecond, 2*time.Second) {
			return
		}
		path := "/admin/orders/" + list.Orders[i].ID + "/actions/" + st.name
		if p.rng.IntN(10) == 0 { // two quick clicks
			go func() { _, _, _, _ = p.once(ctx, "POST", path, st.body) }()
		}
		code, _ := p.ask(ctx, "dashboard: "+st.name, "POST", path, st.body)
		switch {
		case code == http.StatusOK:
			p.l.acks.moved(s.id, number, st.name, false)
		case code >= 400 && code < 500: // held for review, sold out, or the other click was first
			p.l.acks.moved(s.id, number, st.name, true)
			return
		default:
			p.l.acks.moved(s.id, number, st.name, true)
			return
		}
	}
}
