// Package turbo is the Turbo (Egypt) adapter (fixes plan step 22). Turbo publishes no API docs;
// this follows the open-source client github.com/mohamedhekal/shipbridge-turbo (docs/API.md and
// src/TurboDriver.php, read 2026-11-29): the key travels in the JSON body, governorate and area
// are Arabic names, there is no waybill file (a tracking link instead), no rate call and no
// statement API. Open [VERIFY] with Turbo: the status answer's fields and words, pushes.
package turbo

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"coco/services/api/internal/carriers"
)

const prodBase = "https://backoffice.turbo-eg.com/external-api"

type Adapter struct {
	HTTP *http.Client
	Base string
}

func New() *Adapter { return &Adapter{HTTP: &http.Client{Timeout: 20 * time.Second}, Base: prodBase} }

func (a *Adapter) ID() string   { return "turbo" }
func (a *Adapter) Name() string { return "توربو" }

func (a *Adapter) Capabilities() carriers.Capabilities {
	return carriers.Capabilities{
		Cancel:     true,
		CancelNote: "حذف الطلب قبل استلامه",
		Labels:     true,
		CredentialField: []carriers.Field{
			{Key: "authKey", Label: "مفتاح الربط (Authentication Key)", Secret: true, Help: "من business.turbo.info: الإعدادات ثم ربط الشحنات (Shipment Integration)."},
			{Key: "clientCode", Label: "كود العميل الرئيسي (Main Client Code)"},
		},
	}
}

func (a *Adapter) call(ctx context.Context, c carriers.Credentials, path string, body map[string]any) (map[string]any, []byte, error) {
	body["authentication_key"] = c["authKey"]
	b, err := json.Marshal(body)
	if err != nil {
		return nil, nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, a.Base+path, bytes.NewReader(b))
	if err != nil {
		return nil, nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	res, err := a.HTTP.Do(req)
	if err != nil {
		return nil, nil, err
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(res.Body, 5<<20))
	if err != nil {
		return nil, nil, err
	}
	if res.StatusCode == http.StatusUnauthorized || res.StatusCode == http.StatusForbidden {
		return nil, raw, carriers.ErrReconnect
	}
	if res.StatusCode >= 500 || res.StatusCode == http.StatusTooManyRequests {
		return nil, raw, fmt.Errorf("turbo %d", res.StatusCode)
	}
	var out map[string]any
	err = json.Unmarshal(raw, &out)
	if _, told := out["success"]; err != nil || (!told && res.StatusCode < 400) {
		// Not Turbo's own answer (a page in between): neither accepted nor refused.
		return nil, raw, fmt.Errorf("turbo: unreadable answer (%d)", res.StatusCode)
	}
	if ok, _ := out["success"].(bool); !ok && fmt.Sprint(out["success"]) != "1" {
		msg := fmt.Sprint(out["message"])
		if strings.Contains(strings.ToLower(msg), "auth") || strings.Contains(msg, "مفتاح") {
			return out, raw, carriers.ErrReconnect
		}
		return out, raw, fmt.Errorf("%w: turbo %s", carriers.ErrRejected, msg)
	}
	return out, raw, nil
}

// Check searches a made-up barcode: the "order not found" rejection proves the key was accepted,
// a wrong key is refused as such, and anything else (a network failure, a 5xx) means the key was
// never checked, so it is reported and the connect form does not save the values.
func (a *Adapter) Check(ctx context.Context, c carriers.Credentials, _ string) error {
	_, _, err := a.call(ctx, c, "/search-order", map[string]any{"search_Key": "0"})
	if err == nil || errors.Is(err, carriers.ErrRejected) {
		return nil
	}
	return err
}

func (a *Adapter) Create(ctx context.Context, c carriers.Credentials, _ string, r carriers.ShipmentRequest) (carriers.Shipment, error) {
	out, raw, err := a.call(ctx, c, "/add-order", map[string]any{
		"main_client_code": c["clientCode"], "receiver": r.ReceiverName, "phone1": r.ReceiverPhone,
		"government": r.Governorate, "area": r.Zone, "address": r.Address, "notes": r.Notes,
		"invoice_number": r.OrderNumber, "order_summary": r.Description,
		"amount_to_be_collected": float64(r.COD) / 100, "return_amount": 0, "is_order": 0, "can_open": 0,
	})
	if err != nil {
		return carriers.Shipment{Raw: raw}, err
	}
	res, _ := out["result"].(map[string]any)
	bar := fmt.Sprint(res["bar_code"])
	if bar == "" || bar == "<nil>" {
		return carriers.Shipment{Raw: raw}, errors.New("turbo: no barcode in the answer") // accepted: the order may exist there
	}
	return carriers.Shipment{TrackingNumber: bar, Status: carriers.Created, Raw: raw, COD: r.COD}, nil
}

// statusOf reads Turbo's status words in Arabic or English ([VERIFY] the full list with Turbo).
func statusOf(s string) carriers.Status {
	v := strings.ToLower(s)
	has := func(w ...string) bool {
		for _, x := range w {
			if strings.Contains(v, x) {
				return true
			}
		}
		return false
	}
	switch {
	case has("لم يتم التسليم", "لم يتم التوصيل", "مؤجل", "رفض", "not delivered", "undelivered", "postpon", "refus"):
		return carriers.FailedAttempt
	case !has("يتم") && has("تم التسليم", "تم التوصيل", "delivered"): // «سيتم التسليم» holds the same letters
		return carriers.Delivered
	case has("خرج للتوصيل", "مع المندوب", "out for delivery"):
		return carriers.OutForDelivery
	case has("مرتجع للعميل", "تم الارتجاع", "returned"):
		return carriers.Returned
	case has("مرتجع", "return"):
		return carriers.RTO
	case has("ملغي", "الغاء", "إلغاء", "cancel"):
		return carriers.Cancelled
	case has("تم الاستلام", "picked"):
		return carriers.PickedUp
	case has("المخزن", "الفرع", "transit", "warehouse"):
		return carriers.InTransit
	case has("جديد", "new", "created"):
		return carriers.Created
	}
	return carriers.Unknown
}

// statusText finds the status in Turbo's answer, under the names the open-source client reads.
func statusText(m map[string]any) string {
	for _, k := range []string{"status", "Status", "order_status", "current_status", "state", "EnName", "ArName"} {
		if s, ok := m[k].(string); ok && s != "" {
			return s
		}
	}
	for _, k := range []string{"result", "data", "order"} {
		if sub, ok := m[k].(map[string]any); ok {
			if s := statusText(sub); s != "" {
				return s
			}
		}
	}
	return ""
}

func (a *Adapter) Get(ctx context.Context, c carriers.Credentials, _, tracking string) (carriers.Shipment, error) {
	out, raw, err := a.call(ctx, c, "/get-status", map[string]any{"search_Key": tracking})
	if err != nil && err != carriers.ErrReconnect {
		out, raw, err = a.call(ctx, c, "/search-order", map[string]any{"search_Key": tracking})
	}
	if err != nil {
		return carriers.Shipment{Raw: raw}, err
	}
	return carriers.Shipment{TrackingNumber: tracking, Status: statusOf(statusText(out)), Raw: raw}, nil
}

func (a *Adapter) Cancel(ctx context.Context, c carriers.Credentials, _, tracking string) error {
	_, _, err := a.call(ctx, c, "/delete-order", map[string]any{"search_Key": tracking})
	return err
}

// Label: Turbo has no waybill file, only its public tracking page.
func (a *Adapter) Label(_ context.Context, _ carriers.Credentials, _ string, tracking []string) ([]byte, string, error) {
	if len(tracking) != 1 {
		return nil, "", carriers.ErrUnsupported
	}
	return []byte("https://turbo.info/en/tracking/?codes=" + url.QueryEscape(tracking[0])), "url", nil
}

func (a *Adapter) Quote(context.Context, carriers.Credentials, string, carriers.ShipmentRequest) (carriers.Quote, error) {
	return carriers.Quote{}, carriers.ErrUnsupported
}

// Resolve: Turbo takes the Arabic names themselves.
func (a *Adapter) Resolve(_ context.Context, _ carriers.Credentials, governorate, area string) (string, string, string, error) {
	return governorate, strings.TrimSpace(area), "", nil
}
