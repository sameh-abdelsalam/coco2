package metachannels

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

func sign(secret string, body []byte) string {
	m := hmac.New(sha256.New, []byte(secret))
	m.Write(body)
	return "sha256=" + hex.EncodeToString(m.Sum(nil))
}

func TestSignature(t *testing.T) {
	body := []byte(`{"object":"page"}`)
	if !validSignature("s3cret", sign("s3cret", body), body) {
		t.Fatal("a correct signature was refused")
	}
	for _, h := range []string{"", "sha256=", "sha1=abc", sign("other", body), sign("s3cret", []byte("{}"))} {
		if validSignature("s3cret", h, body) {
			t.Fatalf("signature %q was accepted", h)
		}
	}
	if validSignature("", sign("", body), body) {
		t.Fatal("an empty app secret must refuse everything")
	}
}

func TestVerifyChallenge(t *testing.T) {
	r := chi.NewRouter()
	NewWebhook(nil, "s", "tok").PublicRoutes(r)
	cases := map[string]int{
		"/webhooks/meta?hub.mode=subscribe&hub.verify_token=tok&hub.challenge=42":   200,
		"/webhooks/meta?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=42": 403,
	}
	for url, want := range cases {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, url, nil))
		if w.Code != want || (want == 200 && w.Body.String() != "42") {
			t.Fatalf("%s: got %d %q", url, w.Code, w.Body.String())
		}
	}
}

func TestUnsignedPostRefusedBeforeDatabase(t *testing.T) {
	r := chi.NewRouter()
	NewWebhook(nil, "s", "tok").PublicRoutes(r) // nil pool: a refused call must never reach it
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/webhooks/meta", strings.NewReader(`{}`)))
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("got %d", w.Code)
	}
}

func TestParseWhatsAppAndMessenger(t *testing.T) {
	wa := `{"object":"whatsapp_business_account","entry":[{"id":"waba","changes":[{"value":{
		"metadata":{"phone_number_id":"PN1"},"contacts":[{"wa_id":"201001234567","profile":{"name":"Mona"}}],
		"messages":[{"id":"wamid.1","from":"201001234567","timestamp":"1764900000","type":"text","text":{"body":"عايزة اطلب"}}]}}]}]}`
	got, err := parseWebhook([]byte(wa))
	if err != nil || len(got) != 1 {
		t.Fatalf("whatsapp: %v %v", got, err)
	}
	if g := got[0]; g.channelExternalID != "PN1" || g.contactName != "Mona" || g.text != "عايزة اطلب" || g.at.Unix() != 1764900000 {
		t.Fatalf("whatsapp fields: %+v", g)
	}
	ms := `{"object":"page","entry":[{"id":"PAGE1","messaging":[
		{"sender":{"id":"PSID"},"recipient":{"id":"PAGE1"},"timestamp":1764900000000,"message":{"mid":"m1","text":"hi"}},
		{"sender":{"id":"PAGE1"},"recipient":{"id":"PSID"},"timestamp":1764900001000,"message":{"mid":"m2","text":"ok","is_echo":true}},
		{"sender":{"id":"PSID"},"recipient":{"id":"PAGE1"},"timestamp":1764900002000,"read":{"watermark":1}}]}]}`
	got, err = parseWebhook([]byte(ms))
	if err != nil || len(got) != 2 {
		t.Fatalf("messenger: %v %v", got, err)
	}
	if got[0].fromBusiness || got[0].contactID != "PSID" || !got[1].fromBusiness || got[1].contactID != "PSID" {
		t.Fatalf("messenger direction: %+v", got)
	}
}

func TestSealBoundToStoreAndChannel(t *testing.T) {
	s, err := newSealer("an application secret of enough length")
	if err != nil {
		t.Fatal(err)
	}
	tid := uuid.New()
	enc, err := s.seal(tid, "PN1", "EAAG-token")
	if err != nil {
		t.Fatal(err)
	}
	if got, err := s.open(tid, "PN1", enc); err != nil || got != "EAAG-token" {
		t.Fatalf("open: %q %v", got, err)
	}
	if _, err := s.open(uuid.New(), "PN1", enc); err == nil {
		t.Fatal("another store opened the token")
	}
	if _, err := s.open(tid, "PN2", enc); err == nil {
		t.Fatal("another channel opened the token")
	}
}

// What the merchant sends from the WhatsApp Business app (coexistence) is stored as a sent message.
func TestParseWhatsAppAppEcho(t *testing.T) {
	body := `{"object":"whatsapp_business_account","entry":[{"id":"waba","changes":[{"field":"smb_message_echoes","value":{
		"metadata":{"phone_number_id":"PN1"},
		"message_echoes":[{"id":"wamid.2","from":"201110000000","to":"201001234567","timestamp":"1764900100","type":"text","text":{"body":"تمام"}}]}}]}]}`
	got, err := parseWebhook([]byte(body))
	if err != nil || len(got) != 1 {
		t.Fatalf("%v %d", err, len(got))
	}
	if g := got[0]; !g.fromBusiness || g.contactID != "201001234567" || g.text != "تمام" || g.channelExternalID != "PN1" {
		t.Fatalf("%+v", g)
	}
}

// Delivery and read marks: WhatsApp per message (failure explained), Messenger up to a watermark,
// Instagram up to a named message.
func TestParseStatuses(t *testing.T) {
	wa := `{"entry":[{"changes":[{"value":{"metadata":{"phone_number_id":"PN1"},"statuses":[
		{"id":"wamid.1","status":"read"},{"id":"wamid.2","status":"failed","errors":[{"code":131047}]},{"id":"wamid.3","status":"deleted"}]}}]}]}`
	got, err := parseStatuses([]byte(wa))
	if err != nil || len(got) != 2 || got[0].status != "read" || got[0].messageID != "wamid.1" || got[1].errText == "" || got[1].channelExternalID != "PN1" {
		t.Fatalf("whatsapp: %+v %v", got, err)
	}
	ms := `{"entry":[{"id":"PAGE1","messaging":[
		{"sender":{"id":"PSID"},"delivery":{"watermark":1764900000000}},
		{"sender":{"id":"IGSID"},"read":{"mid":"m9"}}]}]}`
	got, err = parseStatuses([]byte(ms))
	if err != nil || len(got) != 2 || got[0].status != "delivered" || got[0].upTo.UnixMilli() != 1764900000000 ||
		got[1].status != "read" || got[1].upToMid != "m9" || got[1].contactID != "IGSID" {
		t.Fatalf("messenger: %+v %v", got, err)
	}
}

// A customer who shows only a username comes with a BSUID and no number; the chat keys on the BSUID
// and the reply goes to "recipient".
func TestParseWhatsAppUsernameCustomer(t *testing.T) {
	body := `{"object":"whatsapp_business_account","entry":[{"id":"waba","changes":[{"field":"messages","value":{
		"metadata":{"phone_number_id":"PN1"},
		"contacts":[{"user_id":"EG.1349","profile":{"name":"","username":"mona"}}],
		"messages":[{"from_user_id":"EG.1349","id":"wamid.9","timestamp":"1764900100","type":"text","text":{"body":"سلام"}}]}}]}]}`
	got, err := parseWebhook([]byte(body))
	if err != nil || len(got) != 1 {
		t.Fatalf("%v %d", err, len(got))
	}
	if g := got[0]; g.contactID != "EG.1349" || g.contactPhone != "" || g.contactName != "@mona" || g.fromBusiness {
		t.Fatalf("%+v", g)
	}
	if waRecipientKey("EG.1349") != "recipient" || waRecipientKey("201001234567") != "to" {
		t.Fatal("recipient key")
	}
}

func TestInboundTries(t *testing.T) {
	for in, want := range map[string]int{"": 0, "try 1: boom": 1, "try 9: x: y": 9, "boom": 0, "try x: boom": 0} {
		if got := inboundTries(in); got != want {
			t.Errorf("inboundTries(%q) = %d, want %d", in, got, want)
		}
	}
}

// A tapped interactive button, a captioned image and a Messenger postback all carry the
// customer's words; none may file as an empty message.
func TestParseInteractiveCaptionPostback(t *testing.T) {
	wa := `{"object":"whatsapp_business_account","entry":[{"changes":[{"value":{"metadata":{"phone_number_id":"PN1"},
		"messages":[
		{"id":"w1","from":"201001234567","timestamp":"1764900000","type":"interactive","interactive":{"type":"button_reply","button_reply":{"id":"confirm","title":"تأكيد الطلب"}}},
		{"id":"w2","from":"201001234567","timestamp":"1764900001","type":"image","image":{"id":"i1","caption":"دي صورة التحويل"}}]}}]}]}`
	got, err := parseWebhook([]byte(wa))
	if err != nil || len(got) != 2 || got[0].button != "confirm" || got[0].text != "تأكيد الطلب" || got[1].text != "دي صورة التحويل" {
		t.Fatalf("whatsapp interactive/caption: %v %+v", err, got)
	}
	ms := `{"object":"page","entry":[{"id":"PAGE1","messaging":[
		{"sender":{"id":"PSID"},"recipient":{"id":"PAGE1"},"timestamp":1764900000000,"postback":{"mid":"p1","title":"تأكيد","payload":"confirm"}}]}]}`
	got, err = parseWebhook([]byte(ms))
	if err != nil || len(got) != 1 || got[0].button != "confirm" || got[0].text != "تأكيد" || got[0].contactID != "PSID" {
		t.Fatalf("messenger postback: %v %+v", err, got)
	}
}
