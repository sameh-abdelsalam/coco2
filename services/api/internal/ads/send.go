package ads

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"

	"coco/services/api/internal/platform/metaver"
)

// eventNames maps CoCo Orders' events to each platform's names. A missing name is not sent to that
// platform (for example TikTok has no server page view).
var eventNames = map[string]map[string]string{
	"meta": {PageView: "PageView", ViewContent: "ViewContent", AddToCart: "AddToCart", InitiateCheckout: "InitiateCheckout",
		AddPaymentInfo: "AddPaymentInfo", Purchase: "Purchase", OrderConfirmed: "ConfirmedOrder", OrderDelivered: "DeliveredOrder", OrderPaid: "PaidOnline"},
	"tiktok": {ViewContent: "ViewContent", AddToCart: "AddToCart", InitiateCheckout: "InitiateCheckout", AddPaymentInfo: "AddPaymentInfo",
		Purchase: "CompletePayment", OrderConfirmed: "PlaceAnOrder", OrderDelivered: "OrderDelivered", OrderPaid: "PaidOnline"},
	"snapchat": {PageView: "PAGE_VIEW", ViewContent: "VIEW_CONTENT", AddToCart: "ADD_CART", InitiateCheckout: "START_CHECKOUT",
		AddPaymentInfo: "ADD_BILLING", Purchase: "PURCHASE", OrderConfirmed: "CUSTOM_EVENT_1", OrderDelivered: "CUSTOM_EVENT_2", OrderPaid: "CUSTOM_EVENT_3"},
	"google": {PageView: "page_view", ViewContent: "view_item", AddToCart: "add_to_cart", InitiateCheckout: "begin_checkout",
		AddPaymentInfo: "add_payment_info", Purchase: "purchase", OrderConfirmed: "order_confirmed", OrderDelivered: "order_delivered",
		OrderPaid: "order_paid_online", OrderRefund: "refund"},
}

func supports(platform, name string) bool { return eventNames[platform][name] != "" }

// PlatformName is the name the platform receives for a CoCo Orders event.
func PlatformName(platform, name string) string { return eventNames[platform][name] }

// Sender posts one event to a platform and returns the platform's error in its own words.
type Sender struct {
	Client *http.Client
	// Base addresses, replaced in tests.
	MetaURL, TikTokURL, SnapURL, GoogleURL string
}

// NewSender uses the platforms' real addresses.
func NewSender() *Sender {
	return &Sender{
		// No redirects: a redirect could carry a platform token header to another host.
		Client: &http.Client{Timeout: 15 * time.Second,
			CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }},
		MetaURL:   metaver.Graph,
		TikTokURL: "https://business-api.tiktok.com/open_api/v1.3/event/track/",
		SnapURL:   "https://tr.snapchat.com/v3",
		GoogleURL: "https://www.google-analytics.com/mp/collect",
	}
}

// PermanentError is a refusal that will not change on retry (a wrong key or pixel).
type PermanentError struct{ Msg string }

func (e *PermanentError) Error() string { return e.Msg }

func list(s string) []string {
	if s == "" {
		return nil
	}
	return []string{s}
}

func contentIDs(items []Item) []string {
	out := make([]string, 0, len(items))
	for _, it := range items {
		out = append(out, it.ID)
	}
	return out
}

func numItems(items []Item) int {
	n := 0
	for _, it := range items {
		n += it.Quantity
	}
	return n
}

// Send posts the event to the platform with the store's setting.
func (s *Sender) Send(ctx context.Context, platform string, px Pixel, ev Event) error {
	if _, ok := eventNames[platform]; !ok {
		// An unknown platform must fail loudly: returning nil marked the event sent unsent.
		return &PermanentError{Msg: "منصة إعلانات غير معروفة: " + platform}
	}
	name := PlatformName(platform, ev.Name)
	if name == "" {
		return nil
	}
	u := ev.User
	switch platform {
	case "meta":
		body := map[string]any{"data": []any{map[string]any{
			"event_name": name, "event_time": ev.Time.Unix(), "event_id": ev.EventID, "action_source": "website", "event_source_url": ev.URL,
			"user_data": map[string]any{"ph": list(u.PhoneHash), "fn": list(u.FirstNameHash), "ln": list(u.LastNameHash), "ct": list(u.CityHash),
				"country": []string{Hash("eg")}, "external_id": list(u.ExternalIDHash), "client_ip_address": u.IP, "client_user_agent": u.UserAgent,
				"fbp": u.Fbp, "fbc": u.Fbc},
			"custom_data": map[string]any{"currency": ev.Currency, "value": ev.Value, "content_ids": contentIDs(ev.Items), "content_type": "product",
				"num_items": numItems(ev.Items), "order_id": ev.OrderNumber},
		}}}
		if px.TestCode != "" {
			body["test_event_code"] = px.TestCode
		}
		return s.post(ctx, s.MetaURL+"/"+url.PathEscape(px.ID)+"/events", bearer(px.Token), body, metaError)
	case "tiktok":
		contents := []map[string]any{}
		for _, it := range ev.Items {
			contents = append(contents, map[string]any{"content_id": it.ID, "content_name": it.Name, "quantity": it.Quantity, "price": it.Price})
		}
		body := map[string]any{"event_source": "web", "event_source_id": px.ID, "data": []any{map[string]any{
			"event": name, "event_time": ev.Time.Unix(), "event_id": ev.EventID,
			"user":       map[string]any{"phone": u.PhoneHash, "external_id": u.ExternalIDHash, "ttp": u.Ttp, "ttclid": u.Ttclid, "ip": u.IP, "user_agent": u.UserAgent},
			"page":       map[string]any{"url": ev.URL},
			"properties": map[string]any{"currency": ev.Currency, "value": ev.Value, "contents": contents, "content_type": "product", "order_id": ev.OrderNumber},
		}}}
		if px.TestCode != "" {
			body["test_event_code"] = px.TestCode
		}
		return s.post(ctx, s.TikTokURL, map[string]string{"Access-Token": px.Token}, body, tiktokError)
	case "snapchat":
		body := map[string]any{"data": []any{map[string]any{
			"event_name": name, "event_time": ev.Time.Unix(), "event_id": ev.EventID, "action_source": "WEB", "event_source_url": ev.URL,
			"user_data": map[string]any{"ph": list(u.PhoneHash), "fn": list(u.FirstNameHash), "ln": list(u.LastNameHash), "external_id": list(u.ExternalIDHash),
				"client_ip_address": u.IP, "client_user_agent": u.UserAgent, "sc_click_id": u.Sccid},
			"custom_data": map[string]any{"currency": ev.Currency, "value": ev.Value, "order_id": ev.OrderNumber, "content_ids": contentIDs(ev.Items), "num_items": numItems(ev.Items)},
		}}}
		return s.post(ctx, s.SnapURL+"/"+url.PathEscape(px.ID)+"/events", bearer(px.Token), body, nil)
	case "google":
		items := []map[string]any{}
		for _, it := range ev.Items {
			items = append(items, map[string]any{"item_id": it.ID, "item_name": it.Name, "price": it.Price, "quantity": it.Quantity})
		}
		client := u.GaClientID
		if client == "" {
			// GA4 needs a client id; without the browser's one, a stable one from the customer.
			client = fmt.Sprintf("%d.%d", hashNumber(u.ExternalIDHash+u.PhoneHash), ev.Time.Unix())
		}
		params := map[string]any{"currency": ev.Currency, "value": ev.Value, "items": items, "engagement_time_msec": 1}
		if ev.OrderNumber != "" {
			params["transaction_id"] = ev.OrderNumber
		}
		if ev.URL != "" {
			params["page_location"] = ev.URL
		}
		body := map[string]any{"client_id": client, "timestamp_micros": ev.Time.UnixMicro(), "events": []any{map[string]any{"name": name, "params": params}}}
		if u.ExternalIDHash != "" {
			body["user_id"] = u.ExternalIDHash
		}
		return s.post(ctx, s.GoogleURL+"?measurement_id="+url.QueryEscape(px.ID)+"&api_secret="+url.QueryEscape(px.Token), nil, body, nil)
	}
	return nil
}

func hashNumber(s string) uint32 {
	var h uint32 = 2166136261
	for i := 0; i < len(s); i++ {
		h = (h ^ uint32(s[i])) * 16777619
	}
	return h
}

// post sends the body; a 4xx (other than 429) is permanent, anything else is retried. check reads
// an error a platform returns with a 200 answer.
func bearer(token string) map[string]string {
	return map[string]string{"Authorization": "Bearer " + token}
}

func (s *Sender) post(ctx context.Context, endpoint string, headers map[string]string, body any, check func([]byte) error) error {
	raw, err := json.Marshal(body)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(raw))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	res, err := s.Client.Do(req)
	if err != nil {
		// The URL may carry a secret (Google api_secret): keep only the cause, never the address.
		var ue *url.Error
		if errors.As(err, &ue) {
			err = ue.Err
		}
		return fmt.Errorf("تعذر الوصول إلى المنصة: %w", err)
	}
	defer res.Body.Close()
	answer, _ := io.ReadAll(io.LimitReader(res.Body, 8<<10))
	if res.StatusCode >= 400 {
		msg := fmt.Sprintf("ردت المنصة بالخطأ %d: %s", res.StatusCode, strings.TrimSpace(string(answer)))
		// Meta answers a passing fault or its rate limit with a 400 that says so.
		if res.StatusCode != http.StatusTooManyRequests && res.StatusCode < 500 && !metaPassing(answer) {
			return &PermanentError{Msg: msg}
		}
		return fmt.Errorf("%s", msg)
	}
	if check != nil {
		return check(answer)
	}
	return nil
}

// metaPassing says whether an error answer is one Meta asks to try again.
func metaPassing(answer []byte) bool {
	var r struct {
		Error struct {
			IsTransient bool `json:"is_transient"`
			Code        int  `json:"code"`
		} `json:"error"`
	}
	return json.Unmarshal(answer, &r) == nil && (r.Error.IsTransient || slices.Contains([]int{1, 2, 4, 17, 341}, r.Error.Code))
}

// metaError reads Meta's answer; a 200 answer is always accepted.
func metaError([]byte) error { return nil }

// tiktokError reads TikTok's answer: it returns 200 with a non-zero code on a refusal.
func tiktokError(answer []byte) error {
	var r struct {
		Code    int    `json:"code"`
		Message string `json:"message"`
	}
	if json.Unmarshal(answer, &r) == nil && r.Code != 0 {
		return &PermanentError{Msg: fmt.Sprintf("رفضت تيك توك الحدث (%d): %s", r.Code, r.Message)}
	}
	return nil
}
