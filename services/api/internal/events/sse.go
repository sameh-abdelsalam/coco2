// Package events is the live stream of the dashboard (GET /api/v1/events): new orders and order
// changes appear without a reload. Changes are announced with PostgreSQL NOTIFY inside the same
// transaction, so an event goes out only when the change is really saved, and every API server
// receives it (each one LISTENs and fans the events out to its own connected dashboards).
package events

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Channel is the PostgreSQL NOTIFY channel.
const Channel = "coco_events"

// Event is one message to a store's dashboards.
type Event struct {
	Event     string `json:"event"` // order.created | order.updated
	Timestamp string `json:"timestamp"`
	Data      any    `json:"data"`
}

type envelope struct {
	Tenant string          `json:"tenant"`
	Event  string          `json:"event"`
	Data   json.RawMessage `json:"data"`
}

// Notify announces an event inside the caller's transaction; it is delivered on commit only.
// Keep data small (PostgreSQL limits a notification to 8000 bytes): ids, labels, one line of text.
func Notify(ctx context.Context, tx pgx.Tx, tid uuid.UUID, event string, data any) error {
	raw, err := json.Marshal(data)
	if err != nil {
		return err
	}
	b, err := json.Marshal(envelope{Tenant: tid.String(), Event: event, Data: raw})
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `SELECT pg_notify($1, $2)`, Channel, string(b))
	return err
}

// Hub fans out events to the dashboards connected to this server, per store.
type Hub struct {
	mu      sync.RWMutex
	clients map[string]map[chan []byte]struct{}
}

// NewHub returns an empty hub.
func NewHub() *Hub {
	return &Hub{clients: map[string]map[chan []byte]struct{}{}}
}

// Publish sends an event to every dashboard of the store connected here. A dashboard that cannot
// keep up misses the event instead of slowing the others (it reloads on reconnect).
func (h *Hub) Publish(tenantID, eventName string, data any) {
	b, _ := json.Marshal(Event{Event: eventName, Timestamp: time.Now().UTC().Format(time.RFC3339), Data: data})
	h.mu.RLock()
	defer h.mu.RUnlock()
	for ch := range h.clients[tenantID] {
		select {
		case ch <- b:
		default:
		}
	}
}

// heartbeat keeps proxies from closing a quiet stream (nginx allows one hour).
const heartbeat = 25 * time.Second

// ServeSSE streams the store's events to one dashboard until it disconnects.
func (h *Hub) ServeSSE(tenantID string, w http.ResponseWriter, r *http.Request) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming unsupported", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")

	ch := make(chan []byte, 64)
	h.mu.Lock()
	if h.clients[tenantID] == nil {
		h.clients[tenantID] = map[chan []byte]struct{}{}
	}
	h.clients[tenantID][ch] = struct{}{}
	h.mu.Unlock()
	defer func() {
		h.mu.Lock()
		delete(h.clients[tenantID], ch)
		if len(h.clients[tenantID]) == 0 {
			delete(h.clients, tenantID)
		}
		h.mu.Unlock()
	}()

	_, _ = fmt.Fprintf(w, ": connected\n\n")
	flusher.Flush()
	tick := time.NewTicker(heartbeat)
	defer tick.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case <-tick.C:
			_, _ = fmt.Fprintf(w, ": ping\n\n")
			flusher.Flush()
		case msg := <-ch:
			_, _ = fmt.Fprintf(w, "data: %s\n\n", msg)
			flusher.Flush()
		}
	}
}

// Listen receives the notifications of every API server's transactions and publishes them to
// this server's dashboards, reconnecting after a failure until ctx ends.
func (h *Hub) Listen(ctx context.Context, pool *pgxpool.Pool, log *slog.Logger) {
	for ctx.Err() == nil {
		if err := h.listenOnce(ctx, pool); err != nil && ctx.Err() == nil {
			log.Error("events listen", "error", err)
			select {
			case <-ctx.Done():
			case <-time.After(2 * time.Second):
			}
		}
	}
}

func (h *Hub) listenOnce(ctx context.Context, pool *pgxpool.Pool) error {
	conn, err := pool.Acquire(ctx)
	if err != nil {
		return err
	}
	defer conn.Release()
	if _, err := conn.Exec(ctx, "LISTEN "+Channel); err != nil {
		return err
	}
	for {
		n, err := conn.Conn().WaitForNotification(ctx)
		if err != nil {
			return err
		}
		var e envelope
		if err := json.Unmarshal([]byte(n.Payload), &e); err != nil {
			continue
		}
		h.Publish(e.Tenant, e.Event, e.Data)
	}
}
