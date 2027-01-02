package storefront

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"net"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/ads"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/storekeys"
)

// StoreEvent is what a store sends to POST /storefront/events (plan A2): one event with the id its
// browser pixel used, so the platform counts it once. The server adds the visitor's address and
// browser, the cart's customer (hashed) and the visit's source.
type StoreEvent struct {
	Name        string       `json:"name"`
	EventID     string       `json:"eventId"`
	URL         string       `json:"url"`
	CartID      string       `json:"cartId,omitempty"`
	Value       float64      `json:"value,omitempty"`
	Items       []ads.Item   `json:"items,omitempty"`
	Attribution *Attribution `json:"attribution,omitempty"`
}

// maxEventValue bounds an event's value and item prices, in pounds.
const maxEventValue = 100_000_000

// ErrBadEvent is an event with an unknown name or a missing id.
var ErrBadEvent = errors.New("bad event")

// RecordEvent queues a store event for the platforms that send from the server. The purchase is
// not queued here: it is reported from the order itself, at the moment the merchant chose.
func (s *Service) RecordEvent(ctx context.Context, tid uuid.UUID, in StoreEvent, ip, ua string) error {
	in.Name = strings.TrimSpace(in.Name)
	in.EventID = strings.TrimSpace(in.EventID)
	if !ads.StoreEvents[in.Name] || in.EventID == "" || len(in.EventID) > 100 || len(in.Items) > 50 {
		return ErrBadEvent
	}
	// The value and item prices go to the ad platforms as the store's own numbers: a
	// negative or absurd one only poisons the merchant's reporting, so refuse it here.
	if in.Value < 0 || in.Value > maxEventValue || math.IsNaN(in.Value) || math.IsInf(in.Value, 0) {
		return ErrBadEvent
	}
	for _, it := range in.Items {
		if it.Price < 0 || it.Price > maxEventValue || math.IsNaN(it.Price) || math.IsInf(it.Price, 0) ||
			it.Quantity < 0 || it.Quantity > maxLineQuantity {
			return ErrBadEvent
		}
	}
	if in.Name == ads.Purchase {
		return nil
	}
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		cfg, err := ads.LoadConfig(ctx, tx, tid)
		if err != nil {
			return err
		}
		if !cfg.EventOn(in.Name) {
			return nil
		}
		var a Attribution
		if in.Attribution != nil {
			a = in.Attribution.Clean()
		}
		u := ads.User{IP: cut(ip, 64), UserAgent: cut(ua, 400)}
		if id, err := uuid.Parse(in.CartID); err == nil {
			var name, phone, gov string
			var raw []byte
			err := tx.QueryRow(ctx, `SELECT customer_name, customer_phone, governorate, attribution FROM storefront_carts WHERE tenant_id = $1 AND id = $2`, tid, id).
				Scan(&name, &phone, &gov, &raw)
			if err == nil {
				u.PhoneHash, u.ExternalIDHash = ads.HashPhone(phone), ads.HashPhone(phone)
				u.FirstNameHash, u.LastNameHash = ads.NameHashes(name)
				u.CityHash = ads.Hash(gov)
				if a.Empty() {
					_ = json.Unmarshal(raw, &a)
				}
			} else if !errors.Is(err, pgx.ErrNoRows) {
				return err
			}
			if u.ExternalIDHash == "" {
				u.ExternalIDHash = ads.Hash(id.String())
			}
		}
		u.Fbp, u.Fbc, u.Ttp, u.Ttclid, u.Sccid, u.Gclid, u.GaClientID = a.Fbp, a.Fbc, a.Ttp, a.Ttclid, a.Sccid, a.Gclid, a.GaClientID
		for i := range in.Items {
			in.Items[i].ID, in.Items[i].Name = cut(in.Items[i].ID, 100), cut(in.Items[i].Name, 200)
		}
		ev := ads.Event{Name: in.Name, EventID: in.EventID, Time: time.Now(), URL: cut(in.URL, 500), Value: in.Value, Currency: "EGP", Items: in.Items, User: u}
		// Google joins only the two copies of a purchase (by its order number): a visit or a cart sent
		// from the browser and from here would count twice in Analytics.
		cfg.Google.ServerEvents = false
		return ads.Enqueue(ctx, tx, tid, cfg, ev)
	})
}

func cut(s string, n int) string {
	s = strings.TrimSpace(s)
	if r := []rune(s); len(r) > n {
		return string(r[:n])
	}
	return s
}

// setCartClient keeps the browser of the cart's last visit (Meta needs it for server events), and
// whether the cart's speed is the buyer's (timedCart).
func (s *Service) setCartClient(ctx context.Context, tid uuid.UUID, cartID string, ip, ua string, timed bool) {
	id, err := uuid.Parse(cartID)
	if err != nil {
		return
	}
	_ = db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE storefront_carts SET client_ip = $3, user_agent = $4, timed = $5 WHERE tenant_id = $1 AND id = $2`, tid, id, cut(ip, 64), cut(ua, 400), timed)
		return err
	})
}

// timedCart: on the store's page here, or a call with no page at all, the time from the cart to the
// order is the buyer's. A merchant's own site or server may make the cart as it orders.
func (s *Service) timedCart(r *http.Request) bool {
	if visitorIP(r) == "" {
		return false
	}
	origin := r.Header.Get("Origin")
	return origin == "" || strings.HasSuffix(origin, "/"+s.storeHost) || strings.HasSuffix(origin, "."+s.storeHost)
}

// clientIP is the visitor's address (RealIP already put the forwarded one in RemoteAddr, bare).
// A direct connection's RemoteAddr carries a port, also for IPv6 ("[::1]:8080").
func clientIP(r *http.Request) string {
	if host, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
		return host
	}
	return strings.Trim(r.RemoteAddr, "[]") // a bare IPv6 may sit in brackets
}

func (h *Handler) event(w http.ResponseWriter, r *http.Request) {
	var in StoreEvent
	if err := httpx.DecodeJSON(r, &in, 32<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الحدث غير صالحة.", nil)
		return
	}
	err := h.svc.RecordEvent(r.Context(), storekeys.TenantID(r), in, clientIP(r), r.UserAgent())
	if errors.Is(err, ErrBadEvent) {
		httpx.Error(w, http.StatusUnprocessableEntity, "bad_event", "اسم الحدث أو رقمه غير صحيح.", nil)
		return
	}
	if err != nil {
		httpx.Internal(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
