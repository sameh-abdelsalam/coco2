// Package webhooks tells a store's own systems about its orders and stock (storefront plan S6,
// owner 2026-11-29). Events are queued inside the transaction that made them (so a rolled-back
// change sends nothing); coco-worker signs and sends each one, retrying with a growing wait, and
// the owner sees every delivery in Settings > الربط.
package webhooks

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/url"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/events"
)

// Events a store can subscribe to.
const (
	OrderCreated       = "order.created"
	OrderStatusChanged = "order.status_changed"
	PaymentConfirmed   = "payment.confirmed"
	StockChanged       = "stock.changed"
)

// Events lists every event, in the order the dashboard shows them.
var Events = []string{OrderCreated, OrderStatusChanged, PaymentConfirmed, StockChanged}

// Envelope is the body of every delivery.
type Envelope struct {
	ID        string    `json:"id"`
	Event     string    `json:"event"`
	CreatedAt time.Time `json:"createdAt"`
	Data      any       `json:"data"`
}

// EnqueueInTx queues one event for every active endpoint of the store that wants it.
func EnqueueInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, event string, data any) error {
	rows, err := tx.Query(ctx, `SELECT id FROM webhook_endpoints WHERE tenant_id = $1 AND active
		AND (cardinality(events) = 0 OR $2 = ANY(events))`, tid, event)
	if err != nil {
		return err
	}
	var ids []uuid.UUID
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return err
		}
		ids = append(ids, id)
	}
	rows.Close()
	if err := rows.Err(); err != nil || len(ids) == 0 {
		return err
	}
	for _, id := range ids {
		env := Envelope{ID: uuid.NewString(), Event: event, CreatedAt: time.Now().UTC(), Data: data}
		raw, err := json.Marshal(env)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO webhook_deliveries (id, tenant_id, endpoint_id, event, payload) VALUES ($1, $2, $3, $4, $5::jsonb)`,
			env.ID, tid, id, event, string(raw)); err != nil {
			return err
		}
	}
	events.Wake(tx, events.WakeWebhooks)
	return nil
}

// Sign is the X-Coco-Signature header: "t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<body>">".
// The receiver recomputes it with its secret and rejects old timestamps.
func Sign(secret string, at time.Time, body []byte) string {
	t := fmt.Sprint(at.Unix())
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(t + "."))
	mac.Write(body)
	return "t=" + t + ",v1=" + hex.EncodeToString(mac.Sum(nil))
}

// NewSecret is a fresh signing secret ("whsec_" and 32 random bytes in hex).
func NewSecret() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return "whsec_" + hex.EncodeToString(b), nil
}

// ErrBadURL is an address CoCo Orders will not call.
var ErrBadURL = errors.New("bad url")

// CheckURL accepts only https addresses on public hosts, so a webhook can never reach CoCo Orders' own
// servers or a private network (the worker checks the resolved address again before each call).
func CheckURL(raw string) error {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Scheme != "https" || u.Host == "" || u.User != nil || len(raw) > 500 {
		return ErrBadURL
	}
	host := strings.ToLower(u.Hostname())
	if host == "localhost" || strings.HasSuffix(host, ".localhost") || strings.HasSuffix(host, ".local") || strings.HasSuffix(host, ".internal") {
		return ErrBadURL
	}
	if ip := net.ParseIP(host); ip != nil && !PublicIP(ip) {
		return ErrBadURL
	}
	return nil
}

// PublicIP reports an address on the public internet.
func PublicIP(ip net.IP) bool {
	return !(ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() ||
		ip.IsUnspecified() || ip.IsMulticast() || ip.IsInterfaceLocalMulticast()) &&
		!(ip.To4() != nil && ip.To4()[0] == 100 && ip.To4()[1]&0xC0 == 64) // 100.64.0.0/10 shared address space
}

// Backoff is the wait before attempt n+1 (1 min, 5 min, 30 min, 2 h, 6 h); after MaxAttempts the delivery fails.
func Backoff(attempts int) time.Duration {
	waits := []time.Duration{time.Minute, 5 * time.Minute, 30 * time.Minute, 2 * time.Hour, 6 * time.Hour}
	if attempts < 1 {
		attempts = 1
	}
	if attempts > len(waits) {
		return waits[len(waits)-1]
	}
	return waits[attempts-1]
}

// MaxAttempts is how many times a delivery is tried before it is marked failed.
const MaxAttempts = 6

// truncateUTF8 shortens s to at most max bytes without splitting a rune: Postgres refuses text
// that is not valid UTF-8, so a byte-only cut (an error message holding a long non-ASCII URL)
// would make the recording UPDATE fail, and with it the delivery would never record, be claimed
// again and re-sent for ever.
func truncateUTF8(s string, max int) string {
	if len(s) <= max {
		return s
	}
	for max > 0 && !utf8.RuneStart(s[max]) {
		max--
	}
	return s[:max]
}
