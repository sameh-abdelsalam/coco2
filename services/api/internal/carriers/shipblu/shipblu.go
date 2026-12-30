// Package shipblu is the ShipBlu adapter (fixes plan step 18), read only from ShipBlu's official
// docs (docs.shipblu.com tutorial and quick start, and its Postman collection
// /assets/js/ShipBluAPI.json, read 2026-11-29). Shown to merchants for the owner's live trial.
// ShipBlu has no cancel endpoint (cancel from its dashboard), and no rate call in the collection.
// Open [VERIFY]: the exact status casing in answers, the governorate/zone name fields, the push
// payload and signing.
package shipblu

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"

	"coco/services/api/internal/carriers"
)

const prodBase = "https://api.shipblu.com/api/v1"

type Adapter struct {
	HTTP *http.Client
	Base string
}

func New() *Adapter { return &Adapter{HTTP: &http.Client{Timeout: 20 * time.Second}, Base: prodBase} }

func (a *Adapter) ID() string   { return "shipblu" }
func (a *Adapter) Name() string { return "شيب بلو" }

func (a *Adapter) Capabilities() carriers.Capabilities {
	return carriers.Capabilities{
		Cancel:     false,
		CancelNote: "من لوحة شيب بلو فقط",
		Labels:     true,
		Pickup:     true,
		CredentialField: []carriers.Field{{
			Key: "apiKey", Label: "مفتاح الربط (API Key)", Secret: true,
			Help: "من لوحة شيب بلو: تبويب Integrations ثم Generate API Key. اضبط نوع الحساب في ملف التاجر، وإلا يُرفض طلب الاستلام.",
		}},
	}
}

// States are ShipBlu's 17 documented statuses.
var States = carriers.StatusMap{
	"CREATED":            carriers.Created,
	"PICKUP_REQUESTED":   carriers.Created,
	"PICKUP_RESCHEDULED": carriers.Created,
	"PICKED_UP":          carriers.PickedUp,
	"IN_TRANSIT":         carriers.InTransit,
	"EN_ROUTE":           carriers.InTransit,
	"OUT_FOR_DELIVERY":   carriers.OutForDelivery,
	"DELIVERY_ATTEMPTED": carriers.FailedAttempt,
	"DELIVERED":          carriers.Delivered,
	"RETURN_TO_ORIGIN":   carriers.RTO,
	"RETURN_REQUESTED":   carriers.RTO,
	"OUT_FOR_RETURN":     carriers.RTO,
	"RETURN_ATTEMPTED":   carriers.RTO,
	"RETURN_POSTPONED":   carriers.OnHold,
	"RETURN_REFUSED":     carriers.OnHold,
	"RETURNED":           carriers.Returned,
	"CANCELLED":          carriers.Cancelled,
}

// statusOf accepts the documented names in any casing and with spaces or dashes.
func statusOf(s string) carriers.Status {
	return States.Of(strings.NewReplacer(" ", "_", "-", "_").Replace(s))
}

func (a *Adapter) call(ctx context.Context, c carriers.Credentials, method, path string, body any) ([]byte, string, error) {
	var rd io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return nil, "", err
		}
		rd = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, a.Base+path, rd)
	if err != nil {
		return nil, "", err
	}
	req.Header.Set("Authorization", "Api-Key "+c["apiKey"])
	req.Header.Set("Content-Type", "application/json")
	res, err := a.HTTP.Do(req)
	if err != nil {
		return nil, "", err
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(res.Body, 10<<20))
	if err != nil {
		return nil, "", err
	}
	ct := res.Header.Get("Content-Type")
	switch {
	case res.StatusCode == http.StatusUnauthorized || res.StatusCode == http.StatusForbidden:
		return raw, ct, carriers.ErrReconnect
	case res.StatusCode >= 400 && res.StatusCode < 500 && res.StatusCode != http.StatusTooManyRequests:
		return raw, ct, fmt.Errorf("%w: shipblu %d %s", carriers.ErrRejected, res.StatusCode, firstMessage(raw))
	case res.StatusCode >= 300:
		return raw, ct, fmt.Errorf("shipblu %d", res.StatusCode)
	}
	return raw, ct, nil
}

// firstMessage reads ShipBlu's validation answer ({"field": ["message"]} or {"detail": "..."}).
func firstMessage(raw []byte) string {
	var m map[string]any
	if json.Unmarshal(raw, &m) != nil {
		return ""
	}
	for k, v := range m {
		switch x := v.(type) {
		case string:
			return k + ": " + x
		case []any:
			if len(x) > 0 {
				return fmt.Sprint(k, ": ", x[0])
			}
		}
	}
	return ""
}

// Check reads the merchant's own account, the call the quick start uses to test a key.
func (a *Adapter) Check(ctx context.Context, c carriers.Credentials, _ string) error {
	_, _, err := a.call(ctx, c, http.MethodGet, "/merchants/", nil)
	return err
}

type order struct {
	ID             int     `json:"id"`
	TrackingNumber string  `json:"tracking_number"`
	Status         string  `json:"status"`
	CashAmount     float64 `json:"cash_amount"`
}

func (a *Adapter) Create(ctx context.Context, c carriers.Credentials, _ string, r carriers.ShipmentRequest) (carriers.Shipment, error) {
	if r.COD > carriers.Piasters(10000) {
		return carriers.Shipment{}, fmt.Errorf("%w: شيب بلو لا تحصّل أكثر من 10,000 ج.م في الطلب", carriers.ErrRejected)
	}
	zone, err := strconv.Atoi(r.Zone)
	if err != nil {
		return carriers.Shipment{}, fmt.Errorf("%w: منطقة شيب بلو غير معروفة", carriers.ErrRejected)
	}
	body := map[string]any{
		"customer": map[string]any{
			"full_name": r.ReceiverName, "phone": r.ReceiverPhone,
			"address": map[string]any{"line_1": r.Address, "line_2": r.Notes, "zone": zone},
		},
		"packages":                 []any{map[string]any{"package_size": 1, "description": r.Description, "fragile": false}},
		"cash_amount":              float64(r.COD) / 100,
		"merchant_order_reference": r.OrderNumber,
	}
	raw, _, err := a.call(ctx, c, http.MethodPost, "/delivery-orders/", body)
	if err != nil {
		return carriers.Shipment{Raw: raw}, err
	}
	var o order
	_ = json.Unmarshal(raw, &o)
	if o.TrackingNumber == "" {
		return carriers.Shipment{Raw: raw}, fmt.Errorf("shipblu: no tracking number in the answer")
	}
	st := statusOf(o.Status)
	if st == carriers.Unknown {
		st = carriers.Created
	}
	return carriers.Shipment{TrackingNumber: o.TrackingNumber, Status: st, Raw: raw, COD: r.COD}, nil
}

// Get reads an order through the list filtered by tracking number (the collection's only way).
func (a *Adapter) Get(ctx context.Context, c carriers.Credentials, _, tracking string) (carriers.Shipment, error) {
	raw, _, err := a.call(ctx, c, http.MethodGet, "/delivery-orders/?tracking_number="+url.QueryEscape(tracking), nil)
	if err != nil {
		return carriers.Shipment{Raw: raw}, err
	}
	var page struct {
		Results []order `json:"results"`
	}
	_ = json.Unmarshal(raw, &page)
	for _, o := range page.Results {
		if o.TrackingNumber == tracking {
			return carriers.Shipment{TrackingNumber: tracking, Status: statusOf(o.Status), Raw: raw, COD: carriers.Piasters(o.CashAmount)}, nil
		}
	}
	return carriers.Shipment{Raw: raw}, fmt.Errorf("%w: شيب بلو لا تعرف الشحنة %s", carriers.ErrRejected, tracking)
}

func (a *Adapter) Cancel(context.Context, carriers.Credentials, string, string) error {
	return carriers.ErrUnsupported
}

// Label prints the waybills of one or more orders as one PDF, one per page.
func (a *Adapter) Label(ctx context.Context, c carriers.Credentials, _ string, tracking []string) ([]byte, string, error) {
	raw, ct, err := a.call(ctx, c, http.MethodGet, "/orders/shipping-label/?type=pdf&one_per_page=True&tracking_numbers="+url.QueryEscape(strings.Join(tracking, ",")), nil)
	if err != nil {
		return nil, "", err
	}
	if bytes.HasPrefix(raw, []byte("%PDF")) || strings.Contains(ct, "pdf") {
		return raw, "pdf", nil
	}
	// [VERIFY] Some answers may carry a link to the file instead of the file.
	var link struct {
		File string `json:"file"`
		URL  string `json:"url"`
	}
	_ = json.Unmarshal(raw, &link)
	u := link.File
	if u == "" {
		u = link.URL
	}
	if strings.HasPrefix(u, "https://") {
		return []byte(u), "url", nil
	}
	return nil, "", fmt.Errorf("shipblu: label answer is not a PDF")
}

func (a *Adapter) Quote(context.Context, carriers.Credentials, string, carriers.ShipmentRequest) (carriers.Quote, error) {
	return carriers.Quote{}, carriers.ErrUnsupported
}

// norm makes Arabic place names comparable.
func norm(s string) string {
	return strings.NewReplacer("أ", "ا", "إ", "ا", "آ", "ا", "ة", "ه", "ى", "ي", " ", "", "-", "").Replace(strings.ToLower(strings.TrimSpace(s)))
}

// named is a governorate, city or zone; ShipBlu's name fields are matched in any language.
type named map[string]any

func (n named) id() string { return fmt.Sprint(n["id"]) }

// matches: 2 the name itself, 1 a longer name holding it, 0 another place.
func (n named) matches(want string) int {
	w, best := norm(want), 0
	for k, v := range n {
		if s, ok := v.(string); ok && strings.Contains(k, "name") && w != "" {
			if norm(s) == w {
				return 2
			}
			if strings.Contains(norm(s), w) {
				best = 1
			}
		}
	}
	return best
}

func (a *Adapter) list(ctx context.Context, c carriers.Credentials, path string) ([]named, error) {
	raw, _, err := a.call(ctx, c, http.MethodGet, path, nil)
	if err != nil {
		return nil, err
	}
	var out []named
	if json.Unmarshal(raw, &out) == nil {
		return out, nil
	}
	var page struct {
		Results []named `json:"results"`
	}
	return page.Results, json.Unmarshal(raw, &page)
}

// Resolve walks ShipBlu's governorates, cities and zones and returns the zone id the order needs.
// The area's own name, as a zone or a city, comes before a longer name that holds it; an unknown
// place is refused.
func (a *Adapter) Resolve(ctx context.Context, c carriers.Credentials, governorate, area string) (string, string, string, error) {
	govs, err := a.list(ctx, c, "/governorates/")
	if err != nil {
		return "", "", "", err
	}
	var gov named
	best := 0
	for _, g := range govs {
		if m := g.matches(governorate); m > best {
			gov, best = g, m
		}
	}
	if gov == nil {
		return "", "", "", fmt.Errorf("%w: شيب بلو لا تشحن إلى محافظة %s", carriers.ErrRejected, governorate)
	}
	cities, err := a.list(ctx, c, "/governorates/"+gov.id()+"/cities/")
	if err != nil {
		return "", "", "", err
	}
	// The city of that name first, so its zones answer without asking about every other city.
	slices.SortStableFunc(cities, func(a, b named) int { return b.matches(area) - a.matches(area) })
	var city, zone string
	best = 0
	began := time.Now()
	for _, ct := range cities {
		if best == 2 || (best == 1 && time.Since(began) > 10*time.Second) {
			break // found, or near enough with the time left for creating the shipment
		}
		zones, err := a.list(ctx, c, "/cities/"+ct.id()+"/zones/")
		if err != nil && best > 0 {
			break
		}
		if err != nil {
			return "", "", "", err
		}
		cityMatch := ct.matches(area)
		for _, z := range zones {
			m := z.matches(area)
			if m == 2 {
				return ct.id(), z.id(), "", nil
			}
			if m = max(m, cityMatch); m > best {
				city, zone, best = ct.id(), z.id(), m
			}
		}
	}
	if best > 0 {
		return city, zone, "", nil
	}
	return "", "", "", fmt.Errorf("%w: لم تُعرف منطقة «%s» لدى شيب بلو", carriers.ErrRejected, area)
}
