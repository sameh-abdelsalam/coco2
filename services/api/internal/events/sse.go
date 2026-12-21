package events

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"math/rand/v2"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/redis/go-redis/v9"
)

const (
	// heartbeat keeps proxies from closing a quiet stream (Cloudflare closes after 100 s, nginx 1 h).
	heartbeat = 25 * time.Second
	// MaxPerUser is how many streams one user may hold on one server (the dashboard opens one per browser).
	MaxPerUser = 5
	// catchUpMax is the most missed changes sent on reconnect; beyond it the dashboard reads its page again.
	catchUpMax = 500
)

// StoreStatus is announced when the platform stops or restarts a store; its streams end.
const StoreStatus = "store.status"

// MaxStreams is how many streams one server holds; past it a new one is asked to come back later.
var MaxStreams = 20000

type message struct {
	id   string
	body string // the Event as JSON
	name string // its event name, for the permission filter
}

type client struct {
	ch   chan message
	can  func(event, body string) bool
	room string // "" for a dashboard; a customer's page is in the room of what it shows (visitors.go)
}

// Hub fans the stores' events out to the dashboards connected to this server. It subscribes in
// Redis only to the stores that have a dashboard here, so each server carries only its own share.
type Hub struct {
	rdb     *redis.Client
	ps      *redis.PubSub
	mu      sync.Mutex
	clients map[string]map[string]map[*client]struct{} // per store, per room
	users   map[string]int                             // streams per user, or per visitor address
	total   int                                        // dashboards
	guests  int                                        // customers' pages
	last    map[string]string                          // newest id delivered per store, to fill a gap after Redis reconnects
	done    chan struct{}                              // closed when Run ends: every stream ends with it

	// subMu orders the Redis subscribe calls, outside mu, so a slow Redis never stops deliveries.
	subMu      sync.Mutex
	subscribed map[string]bool
}

// NewHub returns a hub reading from rdb; call Run.
func NewHub(rdb *redis.Client) *Hub {
	return &Hub{rdb: rdb, ps: rdb.Subscribe(context.Background()), clients: map[string]map[string]map[*client]struct{}{},
		users: map[string]int{}, last: map[string]string{}, done: make(chan struct{}), subscribed: map[string]bool{}}
}

// Run delivers what Redis publishes until ctx ends; the open streams end with it, so a stopping
// server never waits for them (their dashboards reconnect and catch up). After a Redis reconnect the
// subscriptions come back by themselves, and what was published meanwhile is read from each store's stream.
func (h *Hub) Run(ctx context.Context, log *slog.Logger) {
	defer close(h.done)
	ch := h.ps.ChannelWithSubscriptions(redis.WithChannelSize(1000))
	retry := time.NewTicker(30 * time.Second)
	defer retry.Stop()
	for {
		select {
		case <-ctx.Done():
			_ = h.ps.Close()
			return
		case <-retry.C:
			// A subscribe that failed (Redis down at that moment) is tried again, instead of
			// the store's stream staying silent until every dashboard of it leaves.
			h.mu.Lock()
			tids := make([]string, 0, len(h.clients))
			for tid := range h.clients {
				tids = append(tids, tid)
			}
			h.mu.Unlock()
			for _, tid := range tids {
				h.follow(tid)
			}
		case m, open := <-ch:
			if !open {
				return
			}
			switch m := m.(type) {
			case *redis.Subscription:
				if m.Kind == "subscribe" {
					h.fillGap(ctx, tenantOf(m.Channel), log)
				}
			case *redis.Message:
				id, body, ok := strings.Cut(m.Payload, " ")
				if ok {
					h.deliver(tenantOf(m.Channel), message{id: id, body: body, name: eventName(body)})
				}
			}
		}
	}
}

func tenantOf(channel string) string {
	return strings.TrimSuffix(strings.TrimPrefix(channel, "ev:{"), "}")
}

// eventName reads "event" from the JSON without decoding the rest.
func eventName(body string) string {
	_, rest, _ := strings.Cut(body, `"event":"`)
	name, _, _ := strings.Cut(rest, `"`)
	return name
}

// fillGap sends what a store's stream got after the newest id this server delivered (a resubscribe).
func (h *Hub) fillGap(ctx context.Context, tid string, log *slog.Logger) {
	h.mu.Lock()
	from := h.last[tid]
	h.mu.Unlock()
	if from == "" {
		return
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	xs, err := h.rdb.XRangeN(ctx, key(tid), "("+from, "+", catchUpMax+1).Result()
	if err != nil {
		log.Error("events fill gap", "error", err)
		return
	}
	if len(xs) > catchUpMax {
		// Too much was missed to replay: say reset, so dashboards read their page again
		// instead of silently keeping a state that is missing the tail of the gap.
		h.deliver(tid, message{id: xs[len(xs)-1].ID, body: `{"event":"reset"}`, name: "reset"})
		return
	}
	for _, x := range xs {
		body, _ := x.Values["d"].(string)
		h.deliver(tid, message{id: x.ID, body: body, name: eventName(body)})
	}
}

// deliver hands a message to every stream of the store here. A stream that cannot keep up is
// closed instead of slowing the others; its dashboard reconnects and catches up from its last id.
func (h *Hub) deliver(tid string, m message) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if _, ok := h.clients[tid]; !ok {
		return
	}
	if after(m.id, h.last[tid]) {
		h.last[tid] = m.id
	}
	for _, room := range h.roomsOf(tid, m) {
		for c := range room {
			select {
			case c.ch <- m:
			default:
				close(c.ch)
				delete(room, c)
			}
		}
	}
}

// busy reports whether a new stream would pass the server's or the user's limit.
func (h *Hub) busy(user string, c *client) (server, perUser bool) {
	if c.room != "" {
		return h.guests >= MaxGuests, h.users[user] >= maxPerAddress
	}
	return h.total >= MaxStreams, h.users[user] >= MaxPerUser
}

func (h *Hub) add(tid, user string, c *client) (ok, server bool) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if s, u := h.busy(user, c); s || u {
		return false, s
	}
	if h.clients[tid] == nil {
		h.clients[tid] = map[string]map[*client]struct{}{}
	}
	if h.clients[tid][c.room] == nil {
		h.clients[tid][c.room] = map[*client]struct{}{}
	}
	h.clients[tid][c.room][c] = struct{}{}
	h.users[user]++
	if c.room == "" {
		h.total++
	} else {
		h.guests++
	}
	return true, false
}

// follow subscribes to or leaves a store's channel so it matches whether a stream of it is here.
func (h *Hub) follow(tid string) {
	h.subMu.Lock()
	defer h.subMu.Unlock()
	h.mu.Lock()
	want := len(h.clients[tid]) > 0
	h.mu.Unlock()
	if want == h.subscribed[tid] {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	if want {
		if err := h.ps.Subscribe(ctx, key(tid)); err == nil {
			h.subscribed[tid] = true
		}
	} else if err := h.ps.Unsubscribe(ctx, key(tid)); err == nil {
		delete(h.subscribed, tid)
	}
}

// startedAt records where a new store stream began, so the subscribe confirmation fills what was
// published between that read and the subscription taking effect.
func (h *Hub) startedAt(tid, id string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if _, ok := h.clients[tid]; ok && h.last[tid] == "" && id != "" {
		h.last[tid] = id
	}
}

func (h *Hub) remove(tid, user string, c *client) {
	h.mu.Lock()
	defer h.mu.Unlock()
	delete(h.clients[tid][c.room], c)
	if len(h.clients[tid][c.room]) == 0 {
		delete(h.clients[tid], c.room)
	}
	if h.users[user]--; h.users[user] <= 0 {
		delete(h.users, user)
	}
	if c.room == "" {
		h.total--
	} else {
		h.guests--
	}
	if len(h.clients[tid]) == 0 {
		delete(h.clients, tid)
		delete(h.last, tid)
	}
}

// ServeSSE streams the store's events to one dashboard until it disconnects. can says whether the
// signed-in member may see an event; Last-Event-ID resumes after the last event the dashboard got.
func (h *Hub) ServeSSE(tid, user string, can func(event, body string) bool, w http.ResponseWriter, r *http.Request) {
	h.serve(tid, user, r.Header.Get("Last-Event-ID"), &client{ch: make(chan message, 64), can: can}, w, r)
}

func (h *Hub) serve(tid, user, lastID string, c *client, w http.ResponseWriter, r *http.Request) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming unsupported", http.StatusInternalServerError)
		return
	}
	if ok, server := h.add(tid, user, c); !ok {
		// Spread the retries so a full server is not hit again by everyone at once.
		w.Header().Set("Retry-After", strconv.Itoa(5+rand.IntN(25))) // #nosec G404 -- spreads retries, not a secret
		if server {
			http.Error(w, "busy", http.StatusServiceUnavailable)
		} else {
			http.Error(w, "too many streams", http.StatusTooManyRequests)
		}
		return
	}
	h.follow(tid)
	defer h.follow(tid)
	defer h.remove(tid, user, c)

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")

	if c.room != "" {
		// Browsers reconnect by themselves: spread them, or a deploy brings every customer back at once.
		_, _ = fmt.Fprintf(w, "retry: %d\n\n", 1000+rand.IntN(5000)) // #nosec G404 -- spreads retries, not a secret
	}
	write := func(m message) {
		if c.room != "" {
			m.body = guestBody(m.body)
		}
		_, _ = fmt.Fprintf(w, "id: %s\ndata: %s\n\n", m.id, m.body)
	}
	// Subscribed above, so nothing published from here on is lost; the catch-up may overlap it.
	sent := h.start(r.Context(), tid, lastID, c, write)
	h.startedAt(tid, sent)
	_, _ = fmt.Fprintf(w, ": connected\n\n")
	flusher.Flush()

	tick := time.NewTicker(heartbeat)
	defer tick.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case <-h.done:
			return
		case <-tick.C:
			_, _ = fmt.Fprintf(w, ": ping\n\n")
			flusher.Flush()
		case m, open := <-c.ch:
			if !open {
				return // too slow: the dashboard reconnects and catches up
			}
			if !after(m.id, sent) {
				continue
			}
			sent = m.id
			if m.name == StoreStatus {
				// Stopped or restarted by the platform: the reconnect checks the sign-in again.
				return
			}
			if c.can(m.name, m.body) {
				write(m)
				flusher.Flush()
			}
		}
	}
}

// start sends what the dashboard missed since lastID, or where the stream stands now; it returns
// the newest id written. A gap the stream no longer holds (or too long) is a reset: the dashboard
// reads its open page again.
func (h *Hub) start(ctx context.Context, tid, lastID string, c *client, write func(message)) string {
	newest := func() string {
		xs, err := h.rdb.XRevRangeN(ctx, key(tid), "+", "-", 1).Result()
		if err != nil || len(xs) == 0 {
			return ""
		}
		return xs[0].ID
	}
	// A quiet store has no stream: the dashboard still gets an id ("now"), or every reconnect
	// would read everything again.
	here := func() string {
		if id := newest(); id != "" {
			return id
		}
		return h.nowID(ctx)
	}
	reset := func() string {
		id := here()
		write(message{id: id, body: `{"event":"reset"}`})
		return id
	}
	if lastID == "" {
		id := here()
		if id != "" {
			write(message{id: id, body: `{"event":"hello"}`})
		}
		return id
	}
	if futureID(lastID, h.nowID(ctx)) {
		// An id ahead of the stream (a skewed clock, a copied header): keeping it as "sent"
		// would silence the stream until real time caught up. Start again from here.
		return reset()
	}
	xs, err := h.rdb.XRangeN(ctx, key(tid), lastID, "+", catchUpMax+1).Result()
	if err == nil && len(xs) > 0 && xs[0].ID == lastID {
		xs = xs[1:]
	} else if err != nil || !h.keptSince(ctx, tid, lastID) {
		// Gone from the stream (a day passed, or trimmed) or unreadable.
		return reset()
	}
	if len(xs) > catchUpMax {
		return reset() // too much to replay
	}
	sent := lastID
	for _, x := range xs {
		body, _ := x.Values["d"].(string)
		// A replayed StoreStatus is written like any other and never ends the stream: this request
		// has just passed the sign-in check, and ending here without its id would replay it forever.
		if c.can(eventName(body), body) {
			write(message{id: x.ID, body: body})
		}
		sent = x.ID
	}
	return sent
}

// futureID reports whether lastID is ahead of nowID (the id just before Redis's clock): no real
// event can carry it yet.
func futureID(lastID, nowID string) bool { return nowID != "" && after(lastID, nowID) }

// after compares two stream ids ("ms-seq"): whether a comes after b.
func after(a, b string) bool {
	if b == "" {
		return true
	}
	am, as := splitID(a)
	bm, bs := splitID(b)
	return am > bm || (am == bm && as > bs)
}

// nowID is an id just before Redis's clock: every change written later comes after it, none equals it.
func (h *Hub) nowID(ctx context.Context) string {
	t, err := h.rdb.Time(ctx).Result()
	if err != nil {
		return ""
	}
	return strconv.FormatInt(t.UnixMilli()-1, 10) + "-18446744073709551615"
}

// keptSince says whether every change after lastID is still in the stream though lastID is not (an
// id from nowID): lastID is less than ttl old (an older stream may have expired and started again)
// and nothing after it was trimmed (Redis keeps the newest id it ever dropped; no stream: nothing).
func (h *Hub) keptSince(ctx context.Context, tid, lastID string) bool {
	ms, _ := splitID(lastID)
	t, err := h.rdb.Time(ctx).Result()
	if err != nil || uint64(t.UnixMilli()) >= ms+uint64(ttl.Milliseconds()) {
		return false
	}
	info, err := h.rdb.XInfoStream(ctx, key(tid)).Result()
	if err != nil {
		return errors.Is(err, redis.Nil) || strings.Contains(err.Error(), "no such key")
	}
	return !after(info.MaxDeletedEntryID, lastID)
}

func splitID(id string) (uint64, uint64) {
	ms, seq, _ := strings.Cut(id, "-")
	m, _ := strconv.ParseUint(ms, 10, 64)
	s, _ := strconv.ParseUint(seq, 10, 64)
	return m, s
}
