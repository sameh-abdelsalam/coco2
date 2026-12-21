package events

import (
	"encoding/json"
	"net"
	"net/http"
	"strings"
)

// The customers' pages are live too (owner, 2026-12-21): the store's pages, the order page and the
// payment page hold a stream that says only "something you show changed"; the page then reads its
// own public address again. No detail of the store's events ever goes out here.

// MaxGuests is how many customers' pages one server holds, apart from the dashboards' MaxStreams,
// so a campaign's visitors never close a merchant's screen. Past it a page looks by itself, slowly.
var MaxGuests = 15000

// maxPerAddress is wide: a mobile carrier puts many customers behind one address.
const maxPerAddress = 200

const catalogRoom = "catalog"

// catalogAreas are the changes that a store page may show.
var catalogAreas = map[string]bool{
	"products.changed": true, "categories.changed": true, "stock.changed": true, "settings.changed": true, "discounts.changed": true,
	"theme.changed": true, "themes.changed": true, "pages.changed": true, "integrations.changed": true, "carriers.changed": true,
}

func orderRoom(id string) string { return "order " + strings.ToLower(id) }

// roomOf is the customers' room an event concerns, "" for none.
func roomOf(name, body string) string {
	if catalogAreas[name] {
		return catalogRoom
	}
	if name != "orders.changed" && !strings.HasPrefix(name, "order.") {
		return ""
	}
	var e struct {
		Data struct {
			OrderID string `json:"orderId"`
			ID      string `json:"id"`
		} `json:"data"`
	}
	_ = json.Unmarshal([]byte(body), &e)
	if id := e.Data.OrderID + e.Data.ID; id != "" {
		return orderRoom(id)
	}
	return ""
}

// roomsOf lists who gets a message (h.mu held): every dashboard, and the customers it concerns.
// A store's busy orders never walk through its thousands of visitors.
func (h *Hub) roomsOf(tid string, m message) []map[*client]struct{} {
	rooms := h.clients[tid]
	out := []map[*client]struct{}{rooms[""]}
	if len(rooms) == 1 && rooms[""] != nil {
		return out
	}
	if m.name == "reset" {
		for name, r := range rooms {
			if name != "" {
				out = append(out, r)
			}
		}
	} else if room := roomOf(m.name, m.body); room != "" {
		out = append(out, rooms[room])
	}
	return out
}

// guestBody is all a customer's page is told: where the stream stands ("hello"), or "changed".
func guestBody(body string) string {
	if eventName(body) == "hello" {
		return body
	}
	return `{"event":"changed"}`
}

// ServeGuest streams "changed" to a customer's page: the order's when orderID is given, else the
// store's catalog. EventSource sends Last-Event-ID only when it reconnects by itself, so a page
// that comes back into view gives the last id it saw as ?since=.
func (h *Hub) ServeGuest(tid, orderID string, w http.ResponseWriter, r *http.Request) {
	room := catalogRoom
	if orderID != "" {
		room = orderRoom(orderID)
	}
	lastID := r.Header.Get("Last-Event-ID")
	if lastID == "" {
		lastID = r.URL.Query().Get("since")
	}
	addr := r.RemoteAddr
	if host, _, err := net.SplitHostPort(addr); err == nil {
		addr = host
	}
	can := func(event, body string) bool { return event == "reset" || roomOf(event, body) == room }
	h.serve(tid, "guest "+addr, lastID, &client{ch: make(chan message, 8), can: can, room: room}, w, r)
}
