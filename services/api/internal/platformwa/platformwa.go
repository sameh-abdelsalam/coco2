// Package platformwa sends CoCo's own WhatsApp messages to merchants from the platform number
// (docs/15 "Platform number"): the sign-up and password codes and the subscription messages. Every
// message is an approved template on CoCo's WhatsApp account, sent with CoCo's system token.
package platformwa

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"

	"coco/services/api/internal/platform/egypt"
	"coco/services/api/internal/platform/metaver"
)

// graphBase is Meta's Graph API; tests point it at a fake.
var graphBase = metaver.Graph

// SetGraphURL points the sender at another Graph address (the E2E run's fake); empty keeps Meta's.
func SetGraphURL(u string) {
	if u != "" {
		graphBase = u
	}
}

// ErrOff: the platform number is not set on this server.
var ErrOff = errors.New("platform whatsapp is not configured")

// Sender sends templates from one phone number id.
type Sender struct {
	PhoneID string // PLATFORM_WA_PHONE_ID
	Token   string // META_SYSTEM_TOKEN
	HTTP    *http.Client
}

// New returns nil when the number or the token is missing, so callers can tell it is off.
func New(phoneID, token string) *Sender {
	if phoneID == "" || token == "" {
		return nil
	}
	return &Sender{PhoneID: phoneID, Token: token, HTTP: &http.Client{Timeout: 20 * time.Second}}
}

func text(v string) map[string]string { return map[string]string{"type": "text", "text": v} }

func body(vals ...string) map[string]any {
	ps := make([]map[string]string, len(vals))
	for i, v := range vals {
		ps[i] = text(v)
	}
	return map[string]any{"type": "body", "parameters": ps}
}

// SendCode sends the 6-digit sign-up or password code (template cocoorders_signup_code, copy-code button).
func (s *Sender) SendCode(ctx context.Context, phone, code string) error {
	return s.send(ctx, phone, "cocoorders_signup_code", body(code),
		map[string]any{"type": "button", "sub_type": "url", "index": "0", "parameters": []map[string]string{text(code)}})
}

// Template names and their body values in order (owner 2026-12-08: the owner's name and the
// store's name in every message, dates with the day name, see Day).

// Paid: the subscription is active until the date; its button opens the subscription page, where
// the invoice is shown and printed (owner 2026-12-08: a link, no attached file).
func (s *Sender) Paid(ctx context.Context, phone, name, store, amount, until string) error {
	return s.send(ctx, phone, "cocoorders_plan_paid", body(name, store, amount, until))
}

// Ending: the subscription ends on the date (7 days and 1 day before).
func (s *Sender) Ending(ctx context.Context, phone, name, store, date string) error {
	return s.send(ctx, phone, "cocoorders_plan_ending", body(name, store, date))
}

// Trial sends a free-week message (owner 2026-12-11): kind started, template cocoorders_trial_<kind> with the owner's name, the store and the free week's end.
func (s *Sender) Trial(ctx context.Context, kind, phone, name, store, date string) error {
	return s.send(ctx, phone, "cocoorders_trial_"+kind, body(name, store, date))
}

// Ended: the subscription ended on the date (a plain notice: Meta counts "renew now" wording as marketing).
func (s *Sender) Ended(ctx context.Context, phone, name, store, date string) error {
	return s.send(ctx, phone, "cocoorders_plan_expired", body(name, store, date))
}

var weekdays = [...]string{"الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"}

var cairo = egypt.Cairo

// Day writes a date as the messages show it, in Cairo time: "يوم الخميس 09/12/2027".
func Day(t time.Time) string {
	t = t.In(cairo)
	return "يوم " + weekdays[t.Weekday()] + " " + t.Format("02/01/2006")
}

func (s *Sender) send(ctx context.Context, phone, name string, components ...map[string]any) error {
	if s == nil {
		return ErrOff
	}
	msg := map[string]any{
		"messaging_product": "whatsapp",
		"to":                egypt.Intl(phone),
		"type":              "template",
		"template": map[string]any{
			"name": name, "language": map[string]string{"code": "ar"}, "components": components,
		},
	}
	b, err := json.Marshal(msg)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, graphBase+"/"+s.PhoneID+"/messages", bytes.NewReader(b))
	if err != nil {
		return err
	}
	// The token goes in the header, never the URL: Go puts the URL in transport errors.
	req.Header.Set("Authorization", "Bearer "+s.Token)
	req.Header.Set("Content-Type", "application/json")
	res, err := s.HTTP.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode >= 300 {
		raw, _ := io.ReadAll(io.LimitReader(res.Body, 2048))
		return fmt.Errorf("platform whatsapp %s: %d %s", name, res.StatusCode, raw)
	}
	return nil
}
