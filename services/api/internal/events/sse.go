package events

import (
	"encoding/json"
	"fmt"
	"net/http"
	"sync"
	"time"
)

type Event struct {
	Event     string `json:"event"`
	Timestamp string `json:"timestamp"`
	Data      any    `json:"data"`
}

// Hub fans out real-time SSE events per tenant.
type Hub struct {
	mu      sync.RWMutex
	clients map[string]map[chan []byte]struct{}
}

func NewHub() *Hub {
	return &Hub{clients: map[string]map[chan []byte]struct{}{}}
}

func (h *Hub) Publish(tenantID, eventName string, data any) {
	b, _ := json.Marshal(Event{
		Event:     eventName,
		Timestamp: time.Now().UTC().Format(time.RFC3339),
		Data:      data,
	})
	h.mu.RLock()
	defer h.mu.RUnlock()
	for ch := range h.clients[tenantID] {
		select {
		case ch <- b:
		default:
		}
	}
}

func (h *Hub) ServeSSE(tenantID string, w http.ResponseWriter, r *http.Request) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming unsupported", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")

	ch := make(chan []byte, 32)
	h.mu.Lock()
	if h.clients[tenantID] == nil {
		h.clients[tenantID] = map[chan []byte]struct{}{}
	}
	h.clients[tenantID][ch] = struct{}{}
	h.mu.Unlock()

	defer func() {
		h.mu.Lock()
		delete(h.clients[tenantID], ch)
		h.mu.Unlock()
	}()

	_, _ = fmt.Fprintf(w, ": connected\n\n")
	flusher.Flush()

	for {
		select {
		case <-r.Context().Done():
			return
		case msg := <-ch:
			_, _ = fmt.Fprintf(w, "data: %s\n\n", msg)
			flusher.Flush()
		}
	}
}
