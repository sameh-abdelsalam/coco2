// Package mylerz is the Mylerz adapter (fixes plan step 19), read from Mylerz's own API help
// (integration.mylerz.net/Help, read 2026-11-29). Mylerz gives each merchant a country host,
// a username and a password through its account manager, so the host is one of the connect fields,
// never a fixed address. Mylerz has no pushes: status comes from polling only.
// Open [VERIFY]: the token path and form (the help page does not show it; the usual
// "/token" password grant is used), the status names, and whether City/Neighborhood need codes.
package mylerz

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"coco/services/api/internal/carriers"
	"coco/services/api/internal/webhooks"
)

type Adapter struct{ HTTP *http.Client }

// New reaches public addresses only (redirects too): the merchant types the host, so it must never
// lead to the platform's own services.
func New() *Adapter {
	t := webhooks.PublicTransport()
	t.ResponseHeaderTimeout = 0 // the client's own limit below
	return &Adapter{HTTP: &http.Client{Transport: t, Timeout: 25 * time.Second}}
}

func (a *Adapter) ID() string   { return "mylerz" }
func (a *Adapter) Name() string { return "مايلرز" }

// SupportsTestEnv: this company has a real test environment, apart from the live one.
func (a *Adapter) SupportsTestEnv() bool { return true }

func (a *Adapter) Capabilities() carriers.Capabilities {
	return carriers.Capabilities{
		Cancel:     true,
		CancelNote: "قبل استلام المندوب فقط",
		Labels:     true,
		Pickup:     true,
		CredentialField: []carriers.Field{
			{Key: "host", Label: "عنوان خادم مايلرز", Help: "يعطيه لك مدير حسابك لدى مايلرز، مثل https://integration.mylerz.net"},
			{Key: "username", Label: "اسم المستخدم"},
			{Key: "password", Label: "كلمة المرور", Secret: true},
			{Key: "warehouse", Label: "اسم المخزن لدى مايلرز", Help: "المخزن الذي يستلم منه المندوب."},
		},
	}
}

func base(c carriers.Credentials) (string, error) {
	h := strings.TrimRight(strings.TrimSpace(c["host"]), "/")
	u, err := url.Parse(h)
	if err != nil || u.Scheme != "https" || u.Host == "" {
		return "", fmt.Errorf("%w: عنوان خادم مايلرز يجب أن يبدأ بـ https://", carriers.ErrRejected)
	}
	return h, nil
}

// token signs in with the merchant's username and password ([VERIFY] path and form).
func (a *Adapter) token(ctx context.Context, c carriers.Credentials) (string, error) {
	b, err := base(c)
	if err != nil {
		return "", err
	}
	form := url.Values{"grant_type": {"password"}, "username": {c["username"]}, "password": {c["password"]}}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, b+"/token", strings.NewReader(form.Encode()))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	res, err := a.HTTP.Do(req)
	if err != nil {
		return "", err
	}
	defer res.Body.Close()
	var t struct {
		AccessToken string `json:"access_token"`
	}
	_ = json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&t)
	if res.StatusCode >= 400 || t.AccessToken == "" {
		if res.StatusCode >= 500 {
			return "", fmt.Errorf("mylerz token %d", res.StatusCode)
		}
		return "", carriers.ErrReconnect
	}
	return t.AccessToken, nil
}

// envelope is Mylerz's answer wrapper.
type envelope struct {
	Value            json.RawMessage `json:"Value"`
	IsErrorState     bool            `json:"IsErrorState"`
	ErrorDescription string          `json:"ErrorDescription"`
}

func (a *Adapter) call(ctx context.Context, c carriers.Credentials, method, path string, body any) (envelope, []byte, error) {
	tok, err := a.token(ctx, c)
	if err != nil {
		return envelope{}, nil, err
	}
	b, _ := base(c)
	var rd io.Reader
	if body != nil {
		raw, err := json.Marshal(body)
		if err != nil {
			return envelope{}, nil, err
		}
		rd = bytes.NewReader(raw)
	}
	req, err := http.NewRequestWithContext(ctx, method, b+"/"+strings.TrimLeft(path, "/"), rd)
	if err != nil {
		return envelope{}, nil, err
	}
	req.Header.Set("Authorization", "Bearer "+tok)
	req.Header.Set("Content-Type", "application/json")
	res, err := a.HTTP.Do(req)
	if err != nil {
		return envelope{}, nil, err
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(res.Body, 10<<20))
	if err != nil {
		return envelope{}, nil, err
	}
	if res.StatusCode == http.StatusUnauthorized || res.StatusCode == http.StatusForbidden {
		return envelope{}, raw, carriers.ErrReconnect
	}
	if res.StatusCode >= 500 || res.StatusCode == http.StatusTooManyRequests {
		return envelope{}, raw, fmt.Errorf("mylerz %d", res.StatusCode)
	}
	var e envelope
	if err := json.Unmarshal(raw, &e); err != nil && res.StatusCode < 400 {
		return e, raw, fmt.Errorf("mylerz: unreadable answer: %w", err)
	}
	if res.StatusCode >= 400 || e.IsErrorState {
		return e, raw, fmt.Errorf("%w: mylerz %s", carriers.ErrRejected, e.ErrorDescription)
	}
	return e, raw, nil
}

func (a *Adapter) Check(ctx context.Context, c carriers.Credentials, _ string) error {
	_, _, err := a.call(ctx, c, http.MethodGet, "api/Orders/GetWarehouses", nil)
	return err
}

func (a *Adapter) Create(ctx context.Context, c carriers.Credentials, _ string, r carriers.ShipmentRequest) (carriers.Shipment, error) {
	payment := "COD"
	if r.COD == 0 {
		payment = "PP"
	}
	order := map[string]any{
		"Description": r.Description, "Service_Type": "DTD", "Service": "ND", "Service_Category": "DELIVERY",
		"Payment_Type": payment, "COD_Value": fmt.Sprintf("%.2f", float64(r.COD)/100), "Special_Notes": r.Notes,
		"Customer_Name": r.ReceiverName, "Mobile_No": r.ReceiverPhone, "Street": r.Address,
		"City": r.Governorate, "Neighborhood": r.Zone, "Reference": r.OrderNumber, "Customer_ReferenceNumber": r.OrderNumber,
		"WarehouseName": c["warehouse"], "Country": "Egypt", "Currency": "EGP", "AllowToOpenPackage": false,
		"Pieces": []any{map[string]any{"pieceNo": 1, "Quantity": max(r.Items, 1)}},
	}
	e, raw, err := a.call(ctx, c, http.MethodPost, "api/Orders/AddOrders", []any{order})
	if err != nil {
		return carriers.Shipment{Raw: raw}, err
	}
	var v struct {
		Packages []struct {
			BarCode      string `json:"BarCode"`
			Status       string `json:"Status"`
			ErrorMessage string `json:"ErrorMessage"`
		} `json:"Packages"`
		ErrorMessage string `json:"ErrorMessage"`
	}
	_ = json.Unmarshal(e.Value, &v)
	if len(v.Packages) == 0 || v.Packages[0].BarCode == "" {
		msg := v.ErrorMessage
		if len(v.Packages) > 0 {
			msg = v.Packages[0].ErrorMessage
		}
		if msg == "" { // no refusal and no barcode: the order may exist there
			return carriers.Shipment{Raw: raw}, errors.New("mylerz: no barcode in the answer")
		}
		return carriers.Shipment{Raw: raw}, fmt.Errorf("%w: mylerz %s", carriers.ErrRejected, msg)
	}
	return carriers.Shipment{TrackingNumber: v.Packages[0].BarCode, Status: carriers.Created, Raw: raw, COD: r.COD}, nil
}

// statusOf reads Mylerz's status words ([VERIFY] the full list with Mylerz).
func statusOf(names ...string) carriers.Status {
	s := strings.ToLower(strings.Join(names, " "))
	missed := strings.Contains(s, "undelivered") || strings.Contains(s, "not delivered") || strings.Contains(s, "delivery exception")
	switch {
	case strings.Contains(s, "delivered") && !missed && !strings.Contains(s, "out for") && !strings.Contains(s, "fail") && !strings.Contains(s, "attempt") && !strings.Contains(s, "return"):
		return carriers.Delivered
	case strings.Contains(s, "out for delivery"):
		return carriers.OutForDelivery
	case strings.Contains(s, "fail"), strings.Contains(s, "attempt"):
		return carriers.FailedAttempt
	case strings.Contains(s, "returned"):
		return carriers.Returned
	case strings.Contains(s, "return"):
		return carriers.RTO
	case missed:
		return carriers.FailedAttempt
	case strings.Contains(s, "cancel"):
		return carriers.Cancelled
	case strings.Contains(s, "lost"), strings.Contains(s, "damage"):
		return carriers.LostOrDamaged
	case strings.Contains(s, "hold"):
		return carriers.OnHold
	case strings.Contains(s, "transit"), strings.Contains(s, "hub"), strings.Contains(s, "sort"):
		return carriers.InTransit
	case strings.Contains(s, "picked"):
		return carriers.PickedUp
	case strings.Contains(s, "creat"), strings.Contains(s, "new"), strings.Contains(s, "pending"):
		return carriers.Created
	}
	return carriers.Unknown
}

func (a *Adapter) Get(ctx context.Context, c carriers.Credentials, _, tracking string) (carriers.Shipment, error) {
	e, raw, err := a.call(ctx, c, http.MethodGet, "api/packages/GetPackageStatus?AWB="+url.QueryEscape(tracking), nil)
	if err != nil {
		return carriers.Shipment{Raw: raw}, err
	}
	var v struct {
		Status     string `json:"Status"`
		StatusName string `json:"StatusName"`
		PhaseName  string `json:"PhaseName"`
	}
	_ = json.Unmarshal(e.Value, &v)
	return carriers.Shipment{TrackingNumber: tracking, Status: statusOf(v.StatusName, v.Status, v.PhaseName), Raw: raw}, nil
}

func (a *Adapter) Cancel(ctx context.Context, c carriers.Credentials, _, tracking string) error {
	e, _, err := a.call(ctx, c, http.MethodPost, "api/packages/CancelPackage", []any{map[string]any{"Barcode": tracking}})
	if err != nil {
		return err
	}
	var v []struct {
		IsChanged    bool   `json:"IsChanged"`
		ErrorMessage string `json:"ErrorMessage"`
	}
	_ = json.Unmarshal(e.Value, &v)
	if len(v) == 0 || !v[0].IsChanged {
		msg := "رفضت مايلرز الإلغاء (قد يكون المندوب استلم الشحنة)"
		if len(v) > 0 && v[0].ErrorMessage != "" {
			msg = v[0].ErrorMessage
		}
		return fmt.Errorf("%w: %s", carriers.ErrRejected, msg)
	}
	return nil
}

// Label returns the AWB PDF (Mylerz answers its bytes in Value, base64 in JSON).
func (a *Adapter) Label(ctx context.Context, c carriers.Credentials, _ string, tracking []string) ([]byte, string, error) {
	if len(tracking) != 1 {
		return nil, "", carriers.ErrUnsupported
	}
	e, _, err := a.call(ctx, c, http.MethodPost, "api/packages/GetAWB", map[string]any{"Barcode": tracking[0]})
	if err != nil {
		return nil, "", err
	}
	var s string
	if json.Unmarshal(e.Value, &s) != nil {
		return nil, "", fmt.Errorf("mylerz label answer")
	}
	pdf, err := base64.StdEncoding.DecodeString(s)
	return pdf, "pdf", err
}

func (a *Adapter) Quote(context.Context, carriers.Credentials, string, carriers.ShipmentRequest) (carriers.Quote, error) {
	return carriers.Quote{}, carriers.ErrUnsupported
}
