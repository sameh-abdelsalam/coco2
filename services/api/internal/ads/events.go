package ads

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/events"
)

// Store events and order signals, with CoCo Orders' own names (each platform's name is in send.go).
const (
	PageView         = "PageView"
	ViewContent      = "ViewContent"
	AddToCart        = "AddToCart"
	InitiateCheckout = "InitiateCheckout"
	AddPaymentInfo   = "AddPaymentInfo"
	Purchase         = "Purchase"
	// Order quality signals (sent only when the order really reaches the status).
	OrderConfirmed = "OrderConfirmed"
	OrderDelivered = "OrderDelivered"
	OrderPaid      = "OrderPaidOnline"
	OrderRefund    = "OrderRefund"
)

// StoreEvents are the events a store may send to POST /storefront/events.
var StoreEvents = map[string]bool{PageView: true, ViewContent: true, AddToCart: true, InitiateCheckout: true, AddPaymentInfo: true, Purchase: true}

// Item is a product line of an event.
type Item struct {
	ID       string  `json:"id"`
	Name     string  `json:"name,omitempty"`
	Price    float64 `json:"price"` // pounds
	Quantity int     `json:"quantity"`
}

// User is who the event is about. Personal fields are kept only as SHA-256 hashes, as the
// platforms require; browser and click ids let the server event match the browser's.
type User struct {
	PhoneHash      string `json:"ph,omitempty"`
	FirstNameHash  string `json:"fn,omitempty"`
	LastNameHash   string `json:"ln,omitempty"`
	CityHash       string `json:"ct,omitempty"`
	ExternalIDHash string `json:"xid,omitempty"`
	IP             string `json:"ip,omitempty"`
	UserAgent      string `json:"ua,omitempty"`
	Fbp            string `json:"fbp,omitempty"`
	Fbc            string `json:"fbc,omitempty"`
	Ttp            string `json:"ttp,omitempty"`
	Ttclid         string `json:"ttclid,omitempty"`
	Sccid          string `json:"sccid,omitempty"`
	Gclid          string `json:"gclid,omitempty"`
	GaClientID     string `json:"ga,omitempty"`
}

// Event is one event as queued, the same for every platform (send.go turns it into each
// platform's format at sending time, with the key saved then).
type Event struct {
	Name        string    `json:"name"`
	EventID     string    `json:"eventId"`
	Time        time.Time `json:"time"`
	URL         string    `json:"url,omitempty"`
	Value       float64   `json:"value,omitempty"` // pounds
	Currency    string    `json:"currency"`
	OrderNumber string    `json:"orderNumber,omitempty"`
	Items       []Item    `json:"items,omitempty"`
	User        User      `json:"user"`
}

// Hash is the platforms' hashing: lower case, trimmed, SHA-256 in hex.
func Hash(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	if s == "" {
		return ""
	}
	sum := sha256.Sum256([]byte(s))
	return hex.EncodeToString(sum[:])
}

// HashPhone hashes an Egyptian mobile in international digits (201012345678), as platforms expect.
func HashPhone(phone string) string {
	d := strings.Map(func(r rune) rune {
		if r >= '0' && r <= '9' {
			return r
		}
		if r >= '٠' && r <= '٩' {
			return '0' + (r - '٠')
		}
		return -1
	}, phone)
	switch {
	case d == "":
		return ""
	case strings.HasPrefix(d, "0020"):
		d = d[2:]
	case strings.HasPrefix(d, "0"):
		d = "2" + d
	case len(d) == 10 && strings.HasPrefix(d, "1"):
		// Typed without the leading zero (1012345678): the same mobile as 01012345678.
		d = "20" + d
	}
	return Hash(d)
}

// NameHashes splits a full name into hashed first and last names.
func NameHashes(full string) (first, last string) {
	parts := strings.Fields(full)
	if len(parts) == 0 {
		return "", ""
	}
	first = Hash(parts[0])
	if len(parts) > 1 {
		last = Hash(parts[len(parts)-1])
	}
	return first, last
}

// Enqueue queues an event once for every platform that sends from the server. The (platform,
// event id) pair is unique, so a repeated event is ignored.
func Enqueue(ctx context.Context, tx pgx.Tx, tid uuid.UUID, cfg Config, ev Event) error {
	if ev.Currency == "" {
		ev.Currency = "EGP"
	}
	if ev.Time.IsZero() {
		ev.Time = time.Now()
	}
	payload, err := json.Marshal(ev)
	if err != nil {
		return err
	}
	for _, p := range Platforms {
		if !cfg.SendsFromServer(p) || !supports(p, ev.Name) {
			continue
		}
		if _, err := tx.Exec(ctx, `INSERT INTO ad_events (tenant_id, platform, event_id, name, order_number, payload)
			VALUES ($1, $2, $3, $4, $5, $6::jsonb) ON CONFLICT (tenant_id, platform, event_id) DO NOTHING`,
			tid, p, ev.EventID, ev.Name, ev.OrderNumber, string(payload)); err != nil {
			return err
		}
		events.Wake(tx, events.WakeAds)
	}
	return nil
}
