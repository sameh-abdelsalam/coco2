package metachannels

import (
	"bytes"
	"context"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/platform/testdb"
)

type memFiles map[string][]byte

func (m memFiles) Put(_ context.Context, key, _, _ string, body []byte) error {
	m[key] = body
	return nil
}
func (m memFiles) Delete(_ context.Context, key string) error { delete(m, key); return nil }

// A customer's WhatsApp picture is copied from Meta once and shown in the chat; the merchant's answer
// with a voice goes out as a voice note; removing the channel leaves its files to the sweep.
func TestChatMediaBothWays(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	s, _ := NewSender(pool, "app-secret", "SYS")
	h, err := NewHandler(pool, Config{ServerSecret: "app-secret"})
	if err != nil {
		t.Fatal(err)
	}
	files := memFiles{}
	s.WithMedia(files, "https://files.test")
	h.WithMedia(files, "https://files.test")

	jpg := string([]byte{0xFF, 0xD8, 0xFF, 0xE0, 0, 0, 1, 2})
	var sent string
	var meta *httptest.Server
	meta = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer SYS" {
			t.Errorf("%s without the token", r.URL.Path)
		}
		switch {
		case r.URL.Path == "/MEDIA1":
			_, _ = io.WriteString(w, `{"url":"`+meta.URL+`/file"}`)
		case r.URL.Path == "/file":
			_, _ = io.WriteString(w, jpg)
		case strings.HasSuffix(r.URL.Path, "/messages"):
			b, _ := io.ReadAll(r.Body)
			sent = string(b)
			_, _ = io.WriteString(w, `{"messages":[{"id":"wamid.`+uuid.NewString()+`"}]}`)
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	oldBase, oldHTTP, oldHost := graphBase, mediaHTTP, tokenHost
	graphBase, mediaHTTP, tokenHost = meta.URL, meta.Client(), func(*url.URL) bool { return true }
	t.Cleanup(func() { graphBase, mediaHTTP, tokenHost = oldBase, oldHTTP, oldHost; meta.Close() })

	tid, msgID, channelID := queueReply(t, pool, s)
	if _, err := pool.Exec(ctx, `DELETE FROM messages WHERE id = $1`, msgID); err != nil {
		t.Fatal(err)
	}
	var ext string
	if err := pool.QueryRow(ctx, `UPDATE meta_channels SET kind = 'whatsapp' WHERE id = $1 RETURNING external_id`, channelID).Scan(&ext); err != nil {
		t.Fatal(err)
	}
	in := incoming{channelExternalID: ext, contactID: "201000000000", contactPhone: "201000000000", messageID: "in-" + ext, kind: "image", media: "MEDIA1", at: time.Now()}
	for range 2 { // Meta repeats a webhook
		if err := saveIncoming(ctx, pool, nil, in); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := s.FetchDue(ctx); err != nil {
		t.Fatal(err)
	}
	var chat uuid.UUID
	var key, kind, source, last string
	if err := pool.QueryRow(ctx, `SELECT c.id, m.media_key, m.media_type, m.media_source, c.last_text FROM messages m JOIN conversations c ON c.id = m.conversation_id
		WHERE m.external_id = $1`, in.messageID).Scan(&chat, &key, &kind, &source, &last); err != nil {
		t.Fatal(err)
	}
	if string(files[key]) != jpg || !strings.HasSuffix(key, ".jpg") || kind != "image/jpeg" || source != "" || last != "صورة" {
		t.Fatalf("key %q kind %q source %q last %q", key, kind, source, last)
	}
	var due int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM chat_media_due WHERE tenant_id = $1`, tid).Scan(&due); err != nil || due != 0 {
		t.Fatalf("still due %d %v", due, err)
	}

	// The answer.
	var uid uuid.UUID
	if err := pool.QueryRow(ctx, `INSERT INTO users (tenant_id, name, password_hash, role) VALUES ($1, 'عضو', 'hash', 'owner') RETURNING id`, tid).Scan(&uid); err != nil {
		t.Fatal(err)
	}
	tok, err := auth.SignJWT("s", auth.Claims{UserID: uid.String(), TenantID: tid.String(), Role: "owner"}, time.Hour, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	router := chi.NewRouter()
	router.With(auth.RequireAuth("s")).Post("/conversations/{id}/media", h.replyMedia)
	post := func(kind, text string, data []byte) *httptest.ResponseRecorder {
		var body bytes.Buffer
		form := multipart.NewWriter(&body)
		_ = form.WriteField("kind", kind)
		_ = form.WriteField("text", text)
		part, _ := form.CreateFormFile("file", "file")
		_, _ = part.Write(data)
		_ = form.Close()
		req := httptest.NewRequest(http.MethodPost, "/conversations/"+chat.String()+"/media", &body)
		req.Header.Set("Content-Type", form.FormDataContentType())
		req.Header.Set("Authorization", "Bearer "+tok)
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		return w
	}
	if w := post("image", "", []byte("<html>")); w.Code != http.StatusUnprocessableEntity || len(files) != 1 {
		t.Fatalf("a page was taken: %d, %d files", w.Code, len(files))
	}
	if w := post("audio", "", webmVoice([]byte{8, 1, 2})); w.Code != http.StatusCreated || !strings.Contains(w.Body.String(), ".ogg") {
		t.Fatalf("voice %d %s", w.Code, w.Body)
	}
	if _, err := s.SendDue(ctx); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(sent, `"type":"audio"`) || !strings.Contains(sent, `"voice":true`) || !strings.Contains(sent, `"link":"https://files.test/`) || strings.Contains(sent, `"text"`) {
		t.Fatalf("sent %s", sent)
	}
	if w := post("image", "السعر 100", []byte(jpg)); w.Code != http.StatusCreated {
		t.Fatalf("picture %d %s", w.Code, w.Body)
	}
	if _, err := s.SendDue(ctx); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(sent, `"type":"image"`) || !strings.Contains(sent, `"caption":"السعر 100"`) {
		t.Fatalf("sent %s", sent)
	}

	router.With(auth.RequireAuth("s")).Delete("/channels/{id}", h.disconnect)
	req := httptest.NewRequest(http.MethodDelete, "/channels/"+channelID.String(), nil)
	req.Header.Set("Authorization", "Bearer "+tok)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)
	var loose int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM uploaded_images WHERE tenant_id = $1 AND used_at IS NULL`, tid).Scan(&loose); err != nil || w.Code != http.StatusNoContent || loose != 3 {
		t.Fatalf("removed %d, files left to the sweep %d %v", w.Code, loose, err)
	}
}
