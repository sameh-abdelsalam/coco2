// Package carriers connects a merchant's own shipping-company accounts.
//
// Every company is an adapter behind one Carrier interface and answers in one canonical shape, so
// the order engine, the labels and the cash-on-delivery matching never depend on a company's own
// statuses, money format or label type.
package carriers

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"time"

	"coco/services/api/internal/platform/money"
)

// Status is one of the twelve canonical shipment statuses; every company status maps to one.
type Status string

const (
	Created        Status = "created"
	PickedUp       Status = "picked_up"
	InTransit      Status = "in_transit"
	OutForDelivery Status = "out_for_delivery"
	FailedAttempt  Status = "failed_attempt"
	OnHold         Status = "on_hold"
	Delivered      Status = "delivered"
	RTO            Status = "rto" // return to origin started
	Returned       Status = "returned"
	Cancelled      Status = "cancelled"
	LostOrDamaged  Status = "lost_or_damaged"
	Unknown        Status = "unknown"
)

// AllStatuses lists the canonical statuses in their usual order.
var AllStatuses = []Status{Created, PickedUp, InTransit, OutForDelivery, FailedAttempt, OnHold, Delivered, RTO, Returned, Cancelled, LostOrDamaged, Unknown}

// Terminal reports whether a status no longer changes (polling backs off for these).
func (s Status) Terminal() bool {
	return s == Delivered || s == Returned || s == Cancelled || s == LostOrDamaged
}

// Restocks reports whether the pieces are back at the store: only "returned", never "rto" started.
func (s Status) Restocks() bool { return s == Returned }

// Event is one timestamped status change of a shipment.
type Event struct {
	At       time.Time `json:"at"`
	Status   Status    `json:"status"`
	Raw      string    `json:"raw,omitempty"` // the company's own status code or name
	Reason   string    `json:"reason,omitempty"`
	Attempts int       `json:"attempts,omitempty"`
}

// Shipment is the canonical answer of every adapter.
type Shipment struct {
	TrackingNumber string
	Status         Status
	Raw            json.RawMessage // the company's answer as received, kept for disputes
	COD            money.Piasters  // converted at the adapter boundary, never a float
	Cost           *money.Piasters // nil when the company does not expose its price
	Events         []Event
	Label          []byte
	LabelFormat    string // pdf | html | zpl | url
}

// ShipmentRequest is what the store sends to create a shipment.
type ShipmentRequest struct {
	OrderNumber   string // also the dedupe key where the company has no idempotency key
	ReceiverName  string
	ReceiverPhone string
	Governorate   string
	City          string
	Zone          string
	District      string
	Address       string
	Items         int
	Description   string
	COD           money.Piasters
	Notes         string
	Hook          Hook // where the company pushes status changes, when it can
}

// Quote is a company's price for a shipment.
type Quote struct {
	Shipping  money.Piasters
	COD       money.Piasters // collection fee
	Estimated bool           // true when the company has no price API (the store's own table)
}

// Capabilities says what a company allows through its API, so the dashboard never offers a
// generic button the company refuses (for example cancel after pickup).
// The JSON names are the ones the dashboard reads (CarrierConnectionsCard): without them the
// connect form got no fields at all (owner, 2026-11-30).
type Capabilities struct {
	Webhooks        bool    `json:"webhooks"`
	Cancel          bool    `json:"cancel"`
	CancelNote      string  `json:"cancelNote,omitempty"` // shown when Cancel is false or limited, e.g. "من لوحة الشركة فقط"
	Labels          bool    `json:"labels"`
	Quote           bool    `json:"quote"`
	Pickup          bool    `json:"pickup"`
	RemittanceAPI   bool    `json:"remittanceApi"`
	CredentialField []Field `json:"credentialField"` // only the fields this company needs, in Arabic
}

// Field is one credential input of a company's connect form.
type Field struct {
	Key    string `json:"key"`
	Label  string `json:"label"`
	Secret bool   `json:"secret"`
	Help   string `json:"help,omitempty"`
}

// Credentials are a merchant's values for a company's fields; they never reach the dashboard.
type Credentials map[string]string

// Carrier is one shipping company.
type Carrier interface {
	ID() string
	Name() string
	Capabilities() Capabilities
	// Check is the cheap read call run on connect and from time to time.
	Check(ctx context.Context, c Credentials, env string) error
	Create(ctx context.Context, c Credentials, env string, r ShipmentRequest) (Shipment, error)
	Get(ctx context.Context, c Credentials, env, tracking string) (Shipment, error)
	Cancel(ctx context.Context, c Credentials, env, tracking string) error
	Label(ctx context.Context, c Credentials, env string, tracking []string) ([]byte, string, error)
	Quote(ctx context.Context, c Credentials, env string, r ShipmentRequest) (Quote, error)
}

// TestEnvCarrier is a company with a real test environment (its own test host, or a host the
// merchant types). A company without one must never take "test" credentials: its adapter would
// send them to the live service, so a trial connect or shipment would be a real one.
type TestEnvCarrier interface {
	SupportsTestEnv() bool
}

// SupportsTestEnv reports whether a company may be connected in the test environment.
func SupportsTestEnv(c Carrier) bool {
	t, ok := c.(TestEnvCarrier)
	return ok && t.SupportsTestEnv()
}

// ErrRejected marks a company refusing the request itself (a validation error): never retried.
var ErrRejected = errors.New("COURIER_REJECTED")

// ErrUnsupported is returned for an action the company does not offer through its API.
var ErrUnsupported = errors.New("COURIER_UNSUPPORTED")

// ErrReconnect means the merchant's credentials no longer work.
var ErrReconnect = errors.New("COURIER_RECONNECT_REQUIRED")

// ErrTestOnly means only a test account is connected: it checks the link, it never ships an order.
var ErrTestOnly = errors.New("COURIER_TEST_ACCOUNT_ONLY")

// Piasters converts a company's decimal pounds to integer piasters at the boundary. A negative,
// NaN or absurd company value becomes 0 rather than wrapping into corrupt money.
func Piasters(egp float64) money.Piasters {
	p := math.Round(egp * 100)
	if math.IsNaN(p) || p < 0 || p >= float64(1<<63) {
		return 0
	}
	return money.Piasters(p)
}
