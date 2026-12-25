// Package bosta is the Bosta adapter (fixes plan step 17), shown to merchants for the owner's live
// trial (owner, 2026-11-29). Everything here is read from Bosta's
// official OpenAPI file (docs.bosta.co/api/api.yaml, read 2026-11-29); nothing is taken from
// secondary trackers. Not yet tried on a real Bosta account.
// Open [VERIFY] items: the staging host, webhook signing and retries,
// and the state codes after 47 (delivered, returned, terminated), which the file does not list.
package bosta

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"coco/services/api/internal/carriers"
	"coco/services/api/internal/platform/money"
)

const prodBase = "https://app.bosta.co/api/v2"

// Adapter talks to Bosta with the merchant's own API key.
type Adapter struct {
	HTTP *http.Client
	Base string // tests point it at a local server
}

func New() *Adapter { return &Adapter{HTTP: &http.Client{Timeout: 20 * time.Second}, Base: prodBase} }

func (a *Adapter) ID() string   { return "bosta" }
func (a *Adapter) Name() string { return "بوسطة" }

func (a *Adapter) Capabilities() carriers.Capabilities {
	return carriers.Capabilities{
		Webhooks:   true,
		Cancel:     true,
		CancelNote: "يحتاج مفتاحًا بصلاحية كاملة (Full Access)",
		Labels:     true,
		Quote:      false,
		Pickup:     true,
		CredentialField: []carriers.Field{{
			Key: "apiKey", Label: "مفتاح الربط (API Key)", Secret: true,
			Help: "من لوحة بوسطة: الإعدادات ثم ربط الواجهات (API Integration). يظهر مرة واحدة، فانسخه عند إنشائه.",
		}},
	}
}

// States are the codes the OpenAPI file names (the editable states of PUT /deliveries/...).
var States = carriers.StatusMap{
	"10": carriers.Created,   // Pickup requested
	"11": carriers.Created,   // Waiting for route
	"20": carriers.Created,   // Route Assigned
	"21": carriers.PickedUp,  // Picked up from business
	"22": carriers.PickedUp,  // Picking up from consignee
	"24": carriers.InTransit, // Received at warehouse
	"30": carriers.InTransit, // In transit between Hubs
	"41": carriers.PickedUp,  // Picked up
	"47": carriers.OnHold,    // Exception
}

// statusOf reads a delivery's state: the code when the file lists it, otherwise the state's own
// name for the final states, which Bosta writes in words ([VERIFY] the codes behind them).
func statusOf(code int, value string) carriers.Status {
	if s := States.Of(strconv.Itoa(code)); s != carriers.Unknown {
		return s
	}
	v := strings.ToLower(value)
	switch {
	case strings.Contains(v, "not delivered"), strings.Contains(v, "undelivered"), strings.Contains(v, "failed"):
		// "Not delivered" contains "delivered": it is an exception, never a delivery, and
		// the returned/cancelled words below still win when the state carries them too.
		if strings.Contains(v, "return") {
			return carriers.Returned
		}
		return carriers.OnHold
	case strings.Contains(v, "delivered"):
		return carriers.Delivered
	case strings.Contains(v, "returned"):
		return carriers.Returned
	case strings.Contains(v, "terminated"), strings.Contains(v, "cancel"):
		return carriers.Cancelled
	case strings.Contains(v, "lost"), strings.Contains(v, "damaged"):
		return carriers.LostOrDamaged
	case strings.Contains(v, "out for delivery"):
		return carriers.OutForDelivery
	}
	return carriers.Unknown
}

func (a *Adapter) call(ctx context.Context, c carriers.Credentials, method, path string, body any, out any) ([]byte, error) {
	var rd io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return nil, err
		}
		rd = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, a.Base+path, rd)
	if err != nil {
		return nil, err
	}
	// Bosta takes the raw key, with no "Bearer" before it.
	req.Header.Set("Authorization", c["apiKey"])
	req.Header.Set("Content-Type", "application/json")
	res, err := a.HTTP.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(res.Body, 10<<20))
	if err != nil {
		return nil, err
	}
	switch {
	case res.StatusCode == http.StatusUnauthorized || res.StatusCode == http.StatusForbidden:
		return raw, carriers.ErrReconnect
	case res.StatusCode >= 400 && res.StatusCode < 500 && res.StatusCode != http.StatusTooManyRequests:
		return raw, fmt.Errorf("%w: bosta %d %s", carriers.ErrRejected, res.StatusCode, message(raw))
	case res.StatusCode >= 300:
		return raw, fmt.Errorf("bosta %d", res.StatusCode) // 429 and 5xx: retried later
	}
	if out != nil {
		return raw, json.Unmarshal(raw, out)
	}
	return raw, nil
}

func message(raw []byte) string {
	var m struct {
		Message string `json:"message"`
	}
	_ = json.Unmarshal(raw, &m)
	return m.Message
}

// Check reads the account's own profile: the cheapest call that proves the key works.
func (a *Adapter) Check(ctx context.Context, c carriers.Credentials, _ string) error {
	_, err := a.call(ctx, c, http.MethodGet, "/users/fullData", nil, nil)
	return err
}

type delivery struct {
	TrackingNumber string  `json:"trackingNumber"`
	COD            float64 `json:"cod"`
	State          struct {
		Code  int    `json:"code"`
		Value string `json:"value"`
	} `json:"state"`
}

func (a *Adapter) Create(ctx context.Context, c carriers.Credentials, _ string, r carriers.ShipmentRequest) (carriers.Shipment, error) {
	if r.COD > carriers.Piasters(30000) {
		return carriers.Shipment{}, fmt.Errorf("%w: بوسطة لا تحصّل أكثر من 30,000 ج.م في الشحنة", carriers.ErrRejected)
	}
	first, last, _ := strings.Cut(strings.TrimSpace(r.ReceiverName), " ")
	body := map[string]any{
		"type":                    10, // Deliver
		"cod":                     float64(r.COD) / 100,
		"receiver":                map[string]any{"firstName": first, "lastName": last, "phone": r.ReceiverPhone},
		"dropOffAddress":          map[string]any{"city": r.City, "zoneId": r.Zone, "districtId": r.District, "firstLine": r.Address},
		"businessReference":       r.OrderNumber,
		"uniqueBusinessReference": r.OrderNumber, // the dedupe key: the same order is never shipped twice
		"notes":                   r.Notes,
		"specs":                   map[string]any{"packageDetails": map[string]any{"itemsCount": r.Items, "description": r.Description}},
		"allowToOpenPackage":      false, // opening needs delivery images ([VERIFY] before offering it)
	}
	if r.Hook.URL != "" {
		// The create body takes a push address and the Authorization header Bosta sends with each push.
		body["webhookUrl"] = r.Hook.URL
		body["webhookCustomHeaders"] = map[string]any{"Authorization": "Bearer " + r.Hook.Secret}
	}
	var out struct {
		Data delivery `json:"data"`
	}
	raw, err := a.call(ctx, c, http.MethodPost, "/deliveries?apiVersion=1", body, &out)
	if err != nil {
		return carriers.Shipment{Raw: raw}, err
	}
	return carriers.Shipment{TrackingNumber: out.Data.TrackingNumber, Status: statusOf(out.Data.State.Code, out.Data.State.Value), Raw: raw, COD: r.COD}, nil
}

func (a *Adapter) Get(ctx context.Context, c carriers.Credentials, _, tracking string) (carriers.Shipment, error) {
	var out struct {
		Data delivery `json:"data"`
	}
	raw, err := a.call(ctx, c, http.MethodGet, "/deliveries/business/"+url.PathEscape(tracking), nil, &out)
	if err != nil {
		return carriers.Shipment{Raw: raw}, err
	}
	return carriers.Shipment{TrackingNumber: tracking, Status: statusOf(out.Data.State.Code, out.Data.State.Value), Raw: raw, COD: carriers.Piasters(out.Data.COD)}, nil
}

// Cancel terminates a delivery; Bosta allows it only with a Full Access key.
func (a *Adapter) Cancel(ctx context.Context, c carriers.Credentials, _, tracking string) error {
	_, err := a.call(ctx, c, http.MethodDelete, "/deliveries/business/"+url.PathEscape(tracking)+"/terminate", nil, nil)
	return err
}

// Label prints the air waybills of one or more deliveries (A4, Arabic) as a PDF.
func (a *Adapter) Label(ctx context.Context, c carriers.Credentials, _ string, tracking []string) ([]byte, string, error) {
	var out struct {
		Data string `json:"data"` // [VERIFY] the file names a base64 PDF in data
	}
	_, err := a.call(ctx, c, http.MethodPost, "/deliveries/mass-awb", map[string]any{"trackingNumbers": strings.Join(tracking, ","), "requestedAwbType": "A4", "lang": "ar"}, &out)
	if err != nil {
		return nil, "", err
	}
	pdf, err := base64.StdEncoding.DecodeString(out.Data)
	if err != nil {
		return nil, "", fmt.Errorf("bosta label: %w", err)
	}
	return pdf, "pdf", nil
}

// Quote: Bosta's calculator needs a pricing tier, not a shipment, so the store's own table is used.
func (a *Adapter) Quote(context.Context, carriers.Credentials, string, carriers.ShipmentRequest) (carriers.Quote, error) {
	return carriers.Quote{}, carriers.ErrUnsupported
}

// Webhook is Bosta's status push: the state, the tracking number, and the cash only when delivered.
type Webhook struct {
	TrackingNumber    string   `json:"trackingNumber"`
	State             int      `json:"state"`
	COD               *float64 `json:"cod"`
	ExceptionReason   string   `json:"exceptionReason"`
	BusinessReference string   `json:"businessReference"`
	NumberOfAttempts  int      `json:"numberOfAttempts"`
}

// ParseWebhook turns a pushed body into a canonical event.
func ParseWebhook(raw []byte) (string, carriers.Event, error) {
	var w Webhook
	if err := json.Unmarshal(raw, &w); err != nil || w.TrackingNumber == "" {
		return "", carriers.Event{}, fmt.Errorf("%w: bosta webhook body", carriers.ErrRejected)
	}
	st := statusOf(w.State, "")
	if w.COD != nil && *w.COD > 0 && st == carriers.Unknown {
		// The file: cod is sent only in the Delivered state. A zero proves nothing (a return may carry it):
		// the next poll reads the state in words.
		st = carriers.Delivered
	}
	return w.TrackingNumber, carriers.Event{At: time.Now().UTC(), Status: st, Raw: strconv.Itoa(w.State), Reason: w.ExceptionReason, Attempts: w.NumberOfAttempts}, nil
}

// norm makes Arabic place names comparable (hamza forms, ta marbuta, alef maqsura, spaces).
func norm(s string) string {
	r := strings.NewReplacer("أ", "ا", "إ", "ا", "آ", "ا", "ة", "ه", "ى", "ي", " ", "", "-", "")
	return r.Replace(strings.TrimSpace(s))
}

type bostaCity struct {
	ID     string `json:"_id"`
	Name   string `json:"name"`
	NameAr string `json:"nameAr"`
}

type bostaDistrict struct {
	ZoneID            string `json:"zoneId"`
	ZoneOtherName     string `json:"zoneOtherName"`
	DistrictID        string `json:"districtId"`
	DistrictOtherName string `json:"districtOtherName"`
	DropOff           bool   `json:"dropOffAvailability"`
}

// Resolve finds Bosta's city, zone and district for a governorate and area written in Arabic, from
// Bosta's own lists (GET /cities and /cities/{id}/districts). An area Bosta does not list is
// refused with a clear message rather than guessed.
func (a *Adapter) Resolve(ctx context.Context, c carriers.Credentials, governorate, area string) (city, zone, district string, err error) {
	var cities struct {
		Data json.RawMessage `json:"data"`
	}
	if _, err = a.call(ctx, c, http.MethodGet, "/cities", nil, &cities); err != nil {
		return
	}
	var list []bostaCity
	if json.Unmarshal(cities.Data, &list) != nil {
		var wrapped struct {
			List []bostaCity `json:"list"`
		}
		_ = json.Unmarshal(cities.Data, &wrapped)
		list = wrapped.List
	}
	var cityID string
	for _, ct := range list {
		if norm(ct.NameAr) == norm(governorate) || strings.EqualFold(ct.Name, governorate) {
			city, cityID = ct.Name, ct.ID
			break
		}
	}
	if cityID == "" {
		return "", "", "", fmt.Errorf("%w: بوسطة لا تشحن إلى محافظة %s", carriers.ErrRejected, governorate)
	}
	var ds struct {
		Data []bostaDistrict `json:"data"`
	}
	if _, err = a.call(ctx, c, http.MethodGet, "/cities/"+url.PathEscape(cityID)+"/districts", nil, &ds); err != nil {
		return
	}
	want := norm(area)
	for _, exact := range []bool{true, false} {
		for _, d := range ds.Data {
			if !d.DropOff || want == "" {
				continue
			}
			dn, zn := norm(d.DistrictOtherName), norm(d.ZoneOtherName)
			if (exact && (dn == want || zn == want)) || (!exact && (strings.Contains(dn, want) || strings.Contains(zn, want))) {
				return city, d.ZoneID, d.DistrictID, nil
			}
		}
	}
	return "", "", "", fmt.Errorf("%w: لم تُعرف منطقة «%s» لدى بوسطة. اكتب المنطقة كما تكتبها بوسطة", carriers.ErrRejected, area)
}

// ParseHook reads a Bosta push for the carriers hook receiver; cod comes only on delivery.
func (a *Adapter) ParseHook(raw []byte) (string, carriers.Event, *money.Piasters, error) {
	tracking, ev, err := ParseWebhook(raw)
	if err != nil {
		return "", ev, nil, err
	}
	var w Webhook
	_ = json.Unmarshal(raw, &w)
	if w.COD != nil && ev.Status == carriers.Delivered {
		p := carriers.Piasters(*w.COD)
		return tracking, ev, &p, nil
	}
	return tracking, ev, nil, nil
}
