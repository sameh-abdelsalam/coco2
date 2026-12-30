// Package aramex is the Aramex adapter (fixes plan step 21). Aramex's own developer pages refuse
// outside readers (2026-11-29), so this follows the field names of Aramex's Shipping Services API
// manual as used by public open-source clients (github.com pea5e/Odoo-Integration aramex.py,
// MOHAMEDALIDONIA/laravel-shipflow AramexDriver.php, MohamedAliHamza/pyaramex schemas), on the JSON
// endpoints of ShippingAPI.V2. Aramex has no pushes, no shipment cancel and no remittance API:
// status by polling, cancel from Aramex, cash by the CSV statement.
// Open [VERIFY] with Aramex: the tracking answer and its update codes, the COD service code
// "CODS", and the domestic product codes (DOM / OND).
package aramex

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"coco/services/api/internal/carriers"
	"coco/services/api/internal/webhooks"
)

const (
	prodBase = "https://ws.aramex.net/ShippingAPI.V2"
	testBase = "https://ws.dev.aramex.net/ShippingAPI.V2"
)

type Adapter struct {
	HTTP *http.Client
	Base map[string]string // environment -> base; tests point both at a local server
	// labels fetches the label link Aramex returns: public addresses only, like Mylerz's host,
	// so a label link can never lead the server to its own services.
	labels *http.Client
}

func New() *Adapter {
	t := webhooks.PublicTransport()
	t.ResponseHeaderTimeout = 0 // the client's own limit below
	return &Adapter{HTTP: &http.Client{Timeout: 30 * time.Second}, Base: map[string]string{"prod": prodBase, "test": testBase},
		labels: &http.Client{Transport: t, Timeout: 30 * time.Second}}
}

func (a *Adapter) ID() string   { return "aramex" }
func (a *Adapter) Name() string { return "أرامكس" }

// SupportsTestEnv: this company has a real test environment, apart from the live one.
func (a *Adapter) SupportsTestEnv() bool { return true }

func (a *Adapter) Capabilities() carriers.Capabilities {
	return carriers.Capabilities{
		Cancel:     false,
		CancelNote: "من أرامكس مباشرة، فالربط لا يتيح إلغاء الشحنة",
		Labels:     true,
		CredentialField: []carriers.Field{
			{Key: "username", Label: "اسم المستخدم", Help: "يعطيه لك مدير حسابك لدى أرامكس مع باقي بيانات الربط."},
			{Key: "password", Label: "كلمة المرور", Secret: true},
			{Key: "accountNumber", Label: "رقم الحساب"},
			{Key: "accountPin", Label: "الرقم السري للحساب (PIN)", Secret: true},
			{Key: "accountEntity", Label: "كود الفرع (Account Entity)", Help: "مثل CAI"},
			{Key: "shipperName", Label: "اسم المرسل على البوليصة"},
			{Key: "shipperPhone", Label: "هاتف المرسل"},
			{Key: "shipperCity", Label: "مدينة الاستلام", Help: "كما تكتبها أرامكس، مثل Cairo"},
			{Key: "shipperAddress", Label: "عنوان الاستلام"},
		},
	}
}

func clientInfo(c carriers.Credentials) map[string]any {
	return map[string]any{
		"UserName": c["username"], "Password": c["password"], "Version": "v1.0",
		"AccountNumber": c["accountNumber"], "AccountPin": c["accountPin"],
		"AccountEntity": c["accountEntity"], "AccountCountryCode": "EG", "Source": 24,
	}
}

type notification struct {
	Code    string `json:"Code"`
	Message string `json:"Message"`
}

func notes(ns []notification) string {
	var out []string
	for _, n := range ns {
		out = append(out, strings.TrimSpace(n.Code+" "+n.Message))
	}
	return strings.Join(out, "؛ ")
}

func (a *Adapter) call(ctx context.Context, env, path string, body map[string]any, out any) ([]byte, error) {
	b, err := json.Marshal(body)
	if err != nil {
		return nil, err
	}
	base := a.Base[env]
	if base == "" {
		base = a.Base["prod"]
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, base+path, bytes.NewReader(b))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	res, err := a.HTTP.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(res.Body, 10<<20))
	if err != nil {
		return nil, err
	}
	if res.StatusCode >= 500 || res.StatusCode == http.StatusTooManyRequests {
		return raw, fmt.Errorf("aramex %d", res.StatusCode)
	}
	if res.StatusCode >= 400 {
		return raw, fmt.Errorf("%w: aramex %d", carriers.ErrRejected, res.StatusCode)
	}
	return raw, json.Unmarshal(raw, out)
}

// authFailed reads Aramex's notifications for a sign-in problem (wrong user, password or PIN).
func authFailed(ns []notification) bool {
	for _, n := range ns {
		m := strings.ToLower(n.Message)
		if strings.Contains(m, "invalid") && (strings.Contains(m, "user") || strings.Contains(m, "password") || strings.Contains(m, "pin") || strings.Contains(m, "account")) {
			return true
		}
	}
	return false
}

// Check asks to track a made-up shipment: a wrong user, password or PIN is reported as such.
func (a *Adapter) Check(ctx context.Context, c carriers.Credentials, env string) error {
	var out struct {
		HasErrors     bool           `json:"HasErrors"`
		Notifications []notification `json:"Notifications"`
	}
	_, err := a.call(ctx, env, "/Tracking/Service_1_0.svc/json/TrackShipments",
		map[string]any{"ClientInfo": clientInfo(c), "GetLastTrackingUpdateOnly": true, "Shipments": []string{"0"}}, &out)
	if err != nil {
		return err
	}
	if authFailed(out.Notifications) {
		return carriers.ErrReconnect
	}
	return nil
}

type created struct {
	HasErrors     bool           `json:"HasErrors"`
	Notifications []notification `json:"Notifications"`
	Shipments     []struct {
		ID            string         `json:"ID"`
		HasErrors     bool           `json:"HasErrors"`
		Notifications []notification `json:"Notifications"`
		ShipmentLabel *struct {
			LabelURL string `json:"LabelURL"`
		} `json:"ShipmentLabel"`
	} `json:"Shipments"`
}

func (a *Adapter) Create(ctx context.Context, c carriers.Credentials, env string, r carriers.ShipmentRequest) (carriers.Shipment, error) {
	details := map[string]any{
		"NumberOfPieces": max(r.Items, 1), "ActualWeight": map[string]any{"Unit": "KG", "Value": 1},
		"ProductGroup": "DOM", "ProductType": "OND", "PaymentType": "P",
		"DescriptionOfGoods": r.Description, "GoodsOriginCountry": "EG",
	}
	if r.COD > 0 {
		details["Services"] = "CODS"
		details["CashOnDeliveryAmount"] = map[string]any{"Value": float64(r.COD) / 100, "CurrencyCode": "EGP"}
	}
	shipment := map[string]any{
		"Reference1": r.OrderNumber,
		"Shipper": map[string]any{
			"AccountNumber": c["accountNumber"],
			"PartyAddress":  map[string]any{"Line1": c["shipperAddress"], "City": c["shipperCity"], "CountryCode": "EG"},
			"Contact":       map[string]any{"PersonName": c["shipperName"], "CompanyName": c["shipperName"], "PhoneNumber1": c["shipperPhone"], "CellPhone": c["shipperPhone"]},
		},
		"Consignee": map[string]any{
			"PartyAddress": map[string]any{"Line1": r.Address, "City": r.Governorate, "CountryCode": "EG"},
			"Contact":      map[string]any{"PersonName": r.ReceiverName, "CompanyName": r.ReceiverName, "PhoneNumber1": r.ReceiverPhone, "CellPhone": r.ReceiverPhone},
		},
		"ShippingDateTime": fmt.Sprintf("/Date(%d)/", time.Now().UnixMilli()),
		"Comments":         r.Notes,
		"Details":          details,
	}
	var out created
	raw, err := a.call(ctx, env, "/Shipping/Service_1_0.svc/json/CreateShipments", map[string]any{
		"ClientInfo": clientInfo(c), "Transaction": map[string]any{"Reference1": r.OrderNumber},
		"Shipments": []any{shipment}, "LabelInfo": map[string]any{"ReportID": 9201, "ReportType": "URL"},
	}, &out)
	if err != nil {
		return carriers.Shipment{Raw: raw}, err
	}
	if authFailed(out.Notifications) {
		return carriers.Shipment{Raw: raw}, carriers.ErrReconnect
	}
	// A shipment with a number and no error of its own exists, whatever the answer says around it.
	if len(out.Shipments) == 0 || out.Shipments[0].ID == "" || out.Shipments[0].HasErrors {
		if !out.HasErrors && (len(out.Shipments) == 0 || !out.Shipments[0].HasErrors) {
			return carriers.Shipment{Raw: raw}, fmt.Errorf("aramex: no shipment number in the answer")
		}
		msg := notes(out.Notifications)
		if len(out.Shipments) > 0 {
			msg = strings.Trim(msg+"؛ "+notes(out.Shipments[0].Notifications), "؛ ")
		}
		return carriers.Shipment{Raw: raw}, fmt.Errorf("%w: aramex %s", carriers.ErrRejected, msg)
	}
	sh := carriers.Shipment{TrackingNumber: out.Shipments[0].ID, Status: carriers.Created, Raw: raw, COD: r.COD}
	if l := out.Shipments[0].ShipmentLabel; l != nil && l.LabelURL != "" {
		// Aramex's label link may expire: fetch the PDF now and keep it with the shipment.
		if pdf, err := a.download(ctx, l.LabelURL); err == nil {
			sh.Label, sh.LabelFormat = pdf, "pdf"
		}
	}
	return sh, nil
}

func (a *Adapter) download(ctx context.Context, url string) ([]byte, error) {
	if !strings.HasPrefix(url, "https://") && a.labels != nil {
		return nil, fmt.Errorf("aramex label link is not https")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	cli := a.labels
	if cli == nil { // a test adapter built by hand
		cli = a.HTTP
	}
	res, err := cli.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("aramex label %d", res.StatusCode)
	}
	pdf, err := io.ReadAll(io.LimitReader(res.Body, 10<<20))
	if err == nil && !bytes.HasPrefix(pdf, []byte("%PDF")) {
		err = fmt.Errorf("aramex label answer is not a PDF")
	}
	return pdf, err
}

// statusOf reads Aramex's update description ([VERIFY] the update codes with Aramex).
func statusOf(desc string) carriers.Status {
	s := strings.ToLower(desc)
	switch {
	case strings.Contains(s, "delivered") && !strings.Contains(s, "not delivered") && !strings.Contains(s, "undelivered"):
		return carriers.Delivered
	case strings.Contains(s, "out for delivery"):
		return carriers.OutForDelivery
	case strings.Contains(s, "returned to shipper"), strings.Contains(s, "returned to origin"):
		return carriers.Returned
	case strings.Contains(s, "return"):
		return carriers.RTO
	case strings.Contains(s, "not delivered"), strings.Contains(s, "undelivered"), strings.Contains(s, "attempt"), strings.Contains(s, "refused"):
		return carriers.FailedAttempt
	case strings.Contains(s, "hold"):
		return carriers.OnHold
	case strings.Contains(s, "lost"), strings.Contains(s, "damage"):
		return carriers.LostOrDamaged
	case strings.Contains(s, "picked up"), strings.Contains(s, "collected from shipper"):
		return carriers.PickedUp
	case strings.Contains(s, "transit"), strings.Contains(s, "departed"), strings.Contains(s, "arrived"), strings.Contains(s, "received at"):
		return carriers.InTransit
	case strings.Contains(s, "created"), strings.Contains(s, "record created"):
		return carriers.Created
	}
	return carriers.Unknown
}

func (a *Adapter) Get(ctx context.Context, c carriers.Credentials, env, tracking string) (carriers.Shipment, error) {
	var out struct {
		HasErrors       bool           `json:"HasErrors"`
		Notifications   []notification `json:"Notifications"`
		TrackingResults []struct {
			Key   string `json:"Key"`
			Value []struct {
				UpdateCode        string `json:"UpdateCode"`
				UpdateDescription string `json:"UpdateDescription"`
			} `json:"Value"`
		} `json:"TrackingResults"`
	}
	raw, err := a.call(ctx, env, "/Tracking/Service_1_0.svc/json/TrackShipments",
		map[string]any{"ClientInfo": clientInfo(c), "GetLastTrackingUpdateOnly": true, "Shipments": []string{tracking}}, &out)
	if err != nil {
		return carriers.Shipment{Raw: raw}, err
	}
	if authFailed(out.Notifications) {
		return carriers.Shipment{Raw: raw}, carriers.ErrReconnect
	}
	for _, t := range out.TrackingResults {
		if t.Key == tracking && len(t.Value) > 0 {
			return carriers.Shipment{TrackingNumber: tracking, Status: statusOf(t.Value[0].UpdateDescription), Raw: raw}, nil
		}
	}
	return carriers.Shipment{TrackingNumber: tracking, Status: carriers.Unknown, Raw: raw}, nil
}

func (a *Adapter) Cancel(context.Context, carriers.Credentials, string, string) error {
	return carriers.ErrUnsupported
}

// Label asks Aramex for the waybill link (report 9201) and downloads the PDF at once.
func (a *Adapter) Label(ctx context.Context, c carriers.Credentials, env string, tracking []string) ([]byte, string, error) {
	if len(tracking) != 1 {
		return nil, "", carriers.ErrUnsupported
	}
	n, err := strconv.ParseInt(tracking[0], 10, 64)
	if err != nil {
		return nil, "", fmt.Errorf("%w: رقم شحنة أرامكس غير صحيح", carriers.ErrRejected)
	}
	var out struct {
		HasErrors     bool           `json:"HasErrors"`
		Notifications []notification `json:"Notifications"`
		ShipmentLabel *struct {
			LabelURL string `json:"LabelURL"`
		} `json:"ShipmentLabel"`
	}
	if _, err := a.call(ctx, env, "/Shipping/Service_1_0.svc/json/PrintLabel", map[string]any{
		"ClientInfo": clientInfo(c), "ShipmentNumber": n, "LabelInfo": map[string]any{"ReportID": 9201, "ReportType": "URL"},
	}, &out); err != nil {
		return nil, "", err
	}
	if out.HasErrors || out.ShipmentLabel == nil || out.ShipmentLabel.LabelURL == "" {
		return nil, "", fmt.Errorf("%w: aramex %s", carriers.ErrRejected, notes(out.Notifications))
	}
	pdf, err := a.download(ctx, out.ShipmentLabel.LabelURL)
	return pdf, "pdf", err
}

func (a *Adapter) Quote(context.Context, carriers.Credentials, string, carriers.ShipmentRequest) (carriers.Quote, error) {
	return carriers.Quote{}, carriers.ErrUnsupported
}
