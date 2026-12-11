package auth

import (
	"context"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"

	"coco/services/api/internal/events"
)

// BannedMsg answers a sign-up from a blocked store's phone, email or device (owner 2026-12-11).
const BannedMsg = "لا يمكن إنشاء متجر بهذه البيانات. للاستفسار تواصل مع دعم كوكو أوردرز."

// DeviceCookie keeps the browser id the server first saw, HttpOnly, for a year: clearing the page's
// storage alone does not give a blocked owner a new device.
const DeviceCookie = "coco_dev"

func cleanDevice(d string) string {
	d = strings.TrimSpace(d)
	if len(d) < 16 || len(d) > 64 {
		return ""
	}
	return d
}

// deviceOf is the dashboard's browser id: the server cookie when there is one, else X-Device (a
// random id the page keeps); empty when missing or odd.
func deviceOf(r *http.Request) string {
	if c, err := r.Cookie(DeviceCookie); err == nil {
		if d := cleanDevice(c.Value); d != "" {
			return d
		}
	}
	return cleanDevice(r.Header.Get("X-Device"))
}

// devicesOf is every id the request carries (cookie and header), all checked against bans.
func devicesOf(r *http.Request) []string {
	var out []string
	for _, d := range []string{deviceOf(r), cleanDevice(r.Header.Get("X-Device"))} {
		if d != "" && (len(out) == 0 || out[0] != d) {
			out = append(out, d)
		}
	}
	return out
}

// keepDevice sets the device cookie when the request has none.
func keepDevice(w http.ResponseWriter, r *http.Request) {
	if _, err := r.Cookie(DeviceCookie); err == nil {
		return
	}
	if d := cleanDevice(r.Header.Get("X-Device")); d != "" {
		http.SetCookie(w, &http.Cookie{Name: DeviceCookie, Value: d, Path: "/api/", MaxAge: 365 * 24 * 3600,
			HttpOnly: true, Secure: secureRequest(r), SameSite: http.SameSiteStrictMode})
	}
}

// Banned reports whether a phone, email or any of the devices belongs to a blocked store.
func (s *PGStore) Banned(ctx context.Context, phone, email string, devices []string) (bool, error) {
	if devices == nil {
		devices = []string{}
	}
	var banned bool
	err := s.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM platform_bans WHERE (kind = 'phone' AND value = $1)
		OR (kind = 'email' AND value = lower($2)) OR (kind = 'device' AND value = ANY($3)))`, phone, email, devices).Scan(&banned)
	return banned, err
}

// SeeDevice remembers a device that signed in to the store, so a block bans it too.
func (s *PGStore) SeeDevice(ctx context.Context, tid uuid.UUID, device string) error {
	if device == "" {
		return nil
	}
	_, err := s.pool.Exec(ctx, `INSERT INTO tenant_devices (tenant_id, device_id) VALUES ($1, $2)
		ON CONFLICT (tenant_id, device_id) DO UPDATE SET seen_at = NOW()`, tid, device)
	return err
}

type banStore interface {
	Banned(ctx context.Context, phone, email string, devices []string) (bool, error)
	SeeDevice(ctx context.Context, tid uuid.UUID, device string) error
}

type signInClock interface {
	MarkSignedIn(ctx context.Context, tid, uid uuid.UUID, at time.Time) error
}

// signedIn ends the account's sign-ins on other devices and remembers this device, so a block bans
// every device the account was opened on. The device record never stops the sign-in.
func (h *Handler) signedIn(w http.ResponseWriter, r *http.Request, tid, uid uuid.UUID, at time.Time) error {
	devices := devicesOf(r)
	if len(devices) == 0 {
		return nil // CoCo Pay's sign-in (no browser id) keeps the dashboard open; its phone key takes over
	}
	keepDevice(w, r)
	if bs, ok := h.store.(banStore); ok {
		for _, d := range devices {
			_ = bs.SeeDevice(r.Context(), tid, d)
		}
	}
	if sc, ok := h.store.(signInClock); ok {
		if err := sc.MarkSignedIn(r.Context(), tid, uid, at); err != nil {
			return err
		}
		// Open dashboards reconnect their live stream; the older device's is refused and signs out.
		events.Publish(tid, events.StoreStatus, nil)
	}
	return nil
}
