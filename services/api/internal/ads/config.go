// Package ads is CoCo Orders' ad tracking (owner, 2026-11-28): store events and order
// signals queued per ad platform, sent from the server by coco-worker with retries, a log of every
// answer, campaign performance, short campaign links and product feeds. Platforms are reached
// through their open conversion protocols (Meta Conversions API, TikTok Events API, Snapchat
// Conversions API, Google Analytics 4 Measurement Protocol); no paid middleman.
package ads

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// Platforms in display order.
var Platforms = []string{"meta", "tiktok", "google", "snapchat"}

// Pixel is one platform's setting (store_settings.tracking.<platform>). Token is the server key:
// the Conversions API access token (Meta, Snapchat), the Events API access token (TikTok) or the
// Measurement Protocol API secret (Google). It never leaves the server (settings masks it).
type Pixel struct {
	Enabled      bool   `json:"enabled"`
	ID           string `json:"id"`
	ServerEvents bool   `json:"serverEvents"`
	Token        string `json:"token,omitempty"`
	// TestCode sends events to the platform's test view (Meta, TikTok) instead of the real data.
	TestCode string `json:"testCode,omitempty"`
}

// EventSwitches turns each store event on or off for every platform.
type EventSwitches struct {
	PageView         bool `json:"pageView"`
	ViewContent      bool `json:"viewContent"`
	AddToCart        bool `json:"addToCart"`
	InitiateCheckout bool `json:"initiateCheckout"`
	AddPaymentInfo   bool `json:"addPaymentInfo"`
}

// Config is the store's tracking setting as the server reads it.
type Config struct {
	Meta     Pixel `json:"meta"`
	TikTok   Pixel `json:"tiktok"`
	Google   Pixel `json:"google"`
	Snapchat Pixel `json:"snapchat"`
	// ServerSide is the master switch for sending from the server.
	ServerSide bool `json:"serverSide"`
	// PurchaseAt: when the purchase is reported (ordered, confirmed or delivered).
	PurchaseAt string `json:"purchaseAt"`
	// ConfirmedOrders and OnlinePaidOrders send their own extra events.
	ConfirmedOrders  bool `json:"confirmedOrders"`
	OnlinePaidOrders bool `json:"onlinePaidOrders"`
	// DeliveredOrders sends an extra event when the customer really receives the order.
	DeliveredOrders bool           `json:"deliveredOrders"`
	Events          *EventSwitches `json:"events,omitempty"`
}

// DefaultEvents are on for a store that never chose.
var DefaultEvents = EventSwitches{PageView: true, ViewContent: true, AddToCart: true, InitiateCheckout: true, AddPaymentInfo: true}

// Pixel returns a platform's setting.
func (c Config) Pixel(platform string) Pixel {
	switch platform {
	case "meta":
		return c.Meta
	case "tiktok":
		return c.TikTok
	case "google":
		return c.Google
	case "snapchat":
		return c.Snapchat
	}
	return Pixel{}
}

// SendsFromServer reports whether events for this platform go out from the server.
func (c Config) SendsFromServer(platform string) bool {
	p := c.Pixel(platform)
	return c.ServerSide && p.Enabled && p.ServerEvents && p.ID != "" && p.Token != ""
}

// EventOn reports whether a store event is switched on.
func (c Config) EventOn(name string) bool {
	ev := DefaultEvents
	if c.Events != nil {
		ev = *c.Events
	}
	switch name {
	case PageView:
		return ev.PageView
	case ViewContent:
		return ev.ViewContent
	case AddToCart:
		return ev.AddToCart
	case InitiateCheckout:
		return ev.InitiateCheckout
	case AddPaymentInfo:
		return ev.AddPaymentInfo
	}
	return true
}

// LoadConfig reads the store's tracking setting inside a tenant transaction. A store that never
// saved tracking runs on the defaults; a read that fails is an error, never silent defaults.
func LoadConfig(ctx context.Context, tx pgx.Tx, tid uuid.UUID) (Config, error) {
	c := Config{PurchaseAt: "ordered", ConfirmedOrders: true, OnlinePaidOrders: true}
	var raw []byte
	err := tx.QueryRow(ctx, `SELECT tracking FROM store_settings WHERE tenant_id = $1`, tid).Scan(&raw)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return c, nil
		}
		return c, err
	}
	if len(raw) == 0 {
		return c, nil
	}
	if err := json.Unmarshal(raw, &c); err != nil {
		return c, err
	}
	if c.PurchaseAt == "" {
		c.PurchaseAt = "ordered"
	}
	return c, nil
}

// PublicPixel is what the store may know: which pixels to load in the browser (no keys).
type PublicPixel struct {
	Platform string `json:"platform"`
	ID       string `json:"id"`
}

// PublicConfig is the tracking part of the store's public config.
type PublicConfig struct {
	Pixels     []PublicPixel `json:"pixels"`
	PurchaseAt string        `json:"purchaseAt"`
	Events     EventSwitches `json:"events"`
}

// Public returns the browser side of the setting.
func (c Config) Public() PublicConfig {
	out := PublicConfig{Pixels: []PublicPixel{}, PurchaseAt: c.PurchaseAt, Events: DefaultEvents}
	if c.Events != nil {
		out.Events = *c.Events
	}
	for _, p := range Platforms {
		if px := c.Pixel(p); px.Enabled && px.ID != "" {
			out.Pixels = append(out.Pixels, PublicPixel{Platform: p, ID: px.ID})
		}
	}
	return out
}
