// Package msglinks serves the links behind WhatsApp template buttons: https://<base>/m/<token>
// (migration 0079). A token names what it opens; the address is worked out on each tap from the
// store's current domain or CoCo address, so sent buttons keep working when a store changes either.
package msglinks

import (
	"context"
	"crypto/rand"
	"errors"
	"net/http"
	"net/url"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Link kinds.
const (
	Pay   = "pay"   // ref: the order's pay code (the payment page decides CoCo Pay or a gateway)
	Track = "track" // ref: the order number
	Store = "store" // the store's home
	Cart  = "cart"  // ref: the cart token
)

const alphabet = "23456789abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ"

// New returns the link for a thing inside the caller's transaction: the existing one, or a new token
// (12 characters, about 10^20 values, so a token cannot be guessed). One link per (store, kind, ref).
func New(ctx context.Context, tx pgx.Tx, tid uuid.UUID, kind, ref string) (string, error) {
	var token string
	err := tx.QueryRow(ctx, `SELECT token FROM message_links WHERE tenant_id = $1 AND kind = $2 AND ref = $3`, tid, kind, ref).Scan(&token)
	if err == nil || !errors.Is(err, pgx.ErrNoRows) {
		return token, err
	}
	for try := 0; try < 5; try++ {
		b := make([]byte, 12)
		if _, err := rand.Read(b); err != nil {
			return "", err
		}
		for i, v := range b {
			b[i] = alphabet[int(v)%len(alphabet)]
		}
		// DO NOTHING on either unique key: a token clash must not abort the caller's
		// transaction (a unique violation inside it makes every later statement fail, so
		// drawing again could never work). No row back means a clash: read the link a
		// concurrent message made for this thing, or draw again on a token clash.
		err := tx.QueryRow(ctx, `INSERT INTO message_links (token, tenant_id, kind, ref) VALUES ($1, $2, $3, $4)
			ON CONFLICT DO NOTHING RETURNING token`, string(b), tid, kind, ref).Scan(&token)
		if err == nil {
			return token, nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return "", err
		}
		err = tx.QueryRow(ctx, `SELECT token FROM message_links WHERE tenant_id = $1 AND kind = $2 AND ref = $3`, tid, kind, ref).Scan(&token)
		if err == nil {
			return token, nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return "", err
		}
	}
	return "", errors.New("message link: no free token")
}

// Handler answers taps on /m/{token}.
type Handler struct {
	pool      *pgxpool.Pool
	storeHost string // the platform host the stores open on (cocoorders.com)
	payURL    string // the payment page base, ending in /
}

// NewHandler builds the handler; storeHost is the platform host, payURL the payment page base.
func NewHandler(pool *pgxpool.Pool, storeHost, payURL string) *Handler {
	if payURL != "" && !strings.HasSuffix(payURL, "/") {
		payURL += "/"
	}
	return &Handler{pool: pool, storeHost: storeHost, payURL: payURL}
}

// PublicRoutes mounts /m/{token} (no login: the customer taps it from WhatsApp).
func (h *Handler) PublicRoutes(r chi.Router) { r.Get("/m/{token}", h.open) }

func (h *Handler) open(w http.ResponseWriter, r *http.Request) {
	target, err := h.Target(r.Context(), chi.URLParam(r, "token"))
	if errors.Is(err, pgx.ErrNoRows) {
		http.Error(w, "الرابط غير موجود", http.StatusNotFound)
		return
	}
	if err != nil {
		http.Error(w, "تعذر فتح الرابط الآن.", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	http.Redirect(w, r, target, http.StatusFound)
}

// Target works out where a token opens now. Only CoCo's own addresses are ever produced (the store's
// domain, its CoCo address, the payment page), never an address typed by anyone: no open redirect.
func (h *Handler) Target(ctx context.Context, token string) (string, error) {
	var kind, ref, slug, domain string
	err := h.pool.QueryRow(ctx, `SELECT l.kind, l.ref, t.slug, COALESCE((SELECT d.domain::text FROM store_domains d WHERE d.tenant_id = l.tenant_id AND d.status = 'active'), '')
		FROM message_links l JOIN tenants t ON t.id = l.tenant_id WHERE l.token = $1`, token).Scan(&kind, &ref, &slug, &domain)
	if err != nil {
		return "", err
	}
	return Address(kind, ref, slug, domain, h.storeHost, h.payURL), nil
}

// Address builds a link's address from the store's current names.
func Address(kind, ref, slug, domain, storeHost, payURL string) string {
	base := "https://" + slug + "." + storeHost
	if domain != "" {
		base = "https://" + domain
	}
	switch kind {
	case Pay:
		return payURL + url.PathEscape(ref)
	case Track:
		return base + "/order-success/" + url.PathEscape(ref)
	case Cart:
		return base + "/?cart=" + url.QueryEscape(ref)
	}
	return base + "/"
}
