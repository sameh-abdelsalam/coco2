package mcp

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/catalog"
	"coco/services/api/internal/platform/testdb"
	"coco/services/api/internal/themes"
)

const appSecret = "0123456789abcdef0123456789abcdef"

// An AI tool with the store's token lists the tools, a design with a script is refused with the
// reason, and a clean design is saved; a call without a token is refused.
func TestMCP(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "ai-"+suffix, "المالك", "", "ai-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	token := "coco_ai_test_" + suffix
	if _, err := pool.Exec(ctx, `INSERT INTO ai_tool_tokens (tenant_id, name, token_hash, token_end) VALUES ($1, 'ChatGPT', $2, 'test')`, u.TenantID, hashToken(token)); err != nil {
		t.Fatal(err)
	}
	designs := themes.NewDesigns(pool)
	r := chi.NewRouter()
	NewServer(NewTokens(pool), designs, catalog.NewPGStore(pool), "cocoorders.com").Routes(r)
	srv := httptest.NewServer(r)
	defer srv.Close()

	rpc := func(tok, method string, params any) (int, map[string]any) {
		body, _ := json.Marshal(map[string]any{"jsonrpc": "2.0", "id": 1, "method": method, "params": params})
		req, _ := http.NewRequest(http.MethodPost, srv.URL+"/mcp", bytes.NewReader(body))
		if tok != "" {
			req.Header.Set("Authorization", "Bearer "+tok)
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		var out map[string]any
		_ = json.NewDecoder(res.Body).Decode(&out)
		return res.StatusCode, out
	}
	if code, _ := rpc("", "tools/list", nil); code != http.StatusUnauthorized {
		t.Fatalf("no token: %d", code)
	}
	if _, err := pool.Exec(ctx, `UPDATE tenants SET paid_until = NULL WHERE id = $1`, u.TenantID); err != nil { // the free week ended
		t.Fatal(err)
	}
	if code, _ := rpc(token, "tools/list", nil); code != http.StatusForbidden {
		t.Fatalf("not subscribed: %d", code)
	}
	if _, err := pool.Exec(ctx, `UPDATE tenants SET paid_until = NOW() + INTERVAL '1 year', period_kind = 'paid' WHERE id = $1`, u.TenantID); err != nil {
		t.Fatal(err)
	}
	_, out := rpc(token, "tools/list", nil)
	if tools := out["result"].(map[string]any)["tools"].([]any); len(tools) != 24 {
		t.Fatalf("tools: %v", out)
	}
	section := "home"
	_, out = rpc(token, "tools/call", map[string]any{"name": "save_design", "arguments": map[string]any{"sections": map[string]string{section: "<script>alert(1)</script>"}}})
	if res := out["result"].(map[string]any); res["isError"] != true {
		t.Fatalf("script accepted: %v", out)
	}
	_, out = rpc(token, "tools/call", map[string]any{"name": "save_design", "arguments": map[string]any{"sections": map[string]string{section: "<h1>{{ store.name }}</h1>"}, "style": "h1{color:#000}"}})
	if res := out["result"].(map[string]any); res["isError"] != false {
		t.Fatalf("clean design refused: %v", out)
	}
	// save_design keeps a draft: the live store does not change until publish_design.
	if live, _ := designs.Get(ctx, u.TenantID); len(live.Sections) != 0 {
		t.Fatalf("draft went live: %+v", live)
	}
	text := out["result"].(map[string]any)["content"].([]any)[0].(map[string]any)["text"].(string)
	if !strings.Contains(text, "ai-"+suffix+".cocoorders.com/?preview=") {
		t.Fatalf("no preview link: %s", text)
	}
	_, out = rpc(token, "tools/call", map[string]any{"name": "save_design", "arguments": map[string]any{"style": "body{color:#111}"}})
	if res := out["result"].(map[string]any); res["isError"] != false {
		t.Fatalf("style-only save refused: %v", out)
	}
	// A style-only save keeps the section saved before it (a save changes, never wipes).
	if dr, err := designs.GetDraft(ctx, u.TenantID); err != nil || !strings.Contains(dr.Sections[section], "store.name") || dr.Style != "body{color:#111}" {
		t.Fatalf("style-only save wiped the design: %+v %v", dr, err)
	}
	if _, out = rpc(token, "tools/call", map[string]any{"name": "save_design", "arguments": map[string]any{"sections": map[string]string{section: "<h1>{{ store.name }}</h1>"}, "style": "h1{color:#000}"}}); out["result"].(map[string]any)["isError"] != false {
		t.Fatalf("save: %v", out)
	}
	_, out = rpc(token, "tools/call", map[string]any{"name": "publish_design", "arguments": map[string]any{}})
	if res := out["result"].(map[string]any); res["isError"] != false {
		t.Fatalf("publish: %v", out)
	}
	d, err := designs.Get(ctx, u.TenantID)
	if err != nil || !strings.Contains(d.Sections[section], "store.name") || d.Style != "h1{color:#000}" {
		t.Fatalf("published design: %+v %v", d, err)
	}
	_, out = rpc(token, "tools/call", map[string]any{"name": "publish_design", "arguments": map[string]any{}})
	if res := out["result"].(map[string]any); res["isError"] != true {
		t.Fatalf("publish without a draft: %v", out)
	}

	// edit_design changes exact parts of the live design into a new draft, all or nothing.
	edit := func(edits ...map[string]any) map[string]any {
		_, out := rpc(token, "tools/call", map[string]any{"name": "edit_design", "arguments": map[string]any{"edits": edits}})
		return out["result"].(map[string]any)
	}
	if res := edit(map[string]any{"in": section, "old": "<h1>", "new": "<h2 class=\"t\">"}, map[string]any{"in": section, "old": "</h1>", "new": "</h2>"}); res["isError"] != false {
		t.Fatalf("edit_design: %v", res)
	}
	if dr, err := designs.GetDraft(ctx, u.TenantID); err != nil || dr.Sections[section] != `<h2 class="t">{{ store.name }}</h2>` || dr.Style != "h1{color:#000}" {
		t.Fatalf("edited draft: %+v %v", dr, err)
	}
	if res := edit(map[string]any{"in": "style", "old": "#000", "new": "#222"}, map[string]any{"in": section, "old": "not there", "new": "x"}); res["isError"] != true {
		t.Fatalf("a failing edit must refuse all: %v", res)
	}
	if dr, _ := designs.GetDraft(ctx, u.TenantID); dr.Style != "h1{color:#000}" {
		t.Fatalf("a refused edit changed the style: %q", dr.Style)
	}
	_, out = rpc(token, "tools/call", map[string]any{"name": "get_starter_theme", "arguments": map[string]any{}})
	if text := out["result"].(map[string]any)["content"].([]any)[0].(map[string]any)["text"].(string); !strings.Contains(text, "content_for_page") {
		t.Fatalf("starter theme: %s", text)
	}

	// The same tools over plain HTTP.
	rest := func(tok, method, path, body string) (int, map[string]any) {
		req, _ := http.NewRequest(method, srv.URL+path, strings.NewReader(body))
		if tok != "" {
			req.Header.Set("Authorization", "Bearer "+tok)
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		var out map[string]any
		_ = json.NewDecoder(res.Body).Decode(&out)
		return res.StatusCode, out
	}
	if code, _ := rest("", http.MethodGet, "/ai/tools", ""); code != http.StatusUnauthorized {
		t.Fatalf("rest without token: %d", code)
	}
	if code, out := rest(token, http.MethodGet, "/ai/tools", ""); code != http.StatusOK || len(out["tools"].([]any)) != 24 {
		t.Fatalf("rest list: %d %v", code, out)
	}
	if code, _ := rest(token, http.MethodPost, "/ai/tools/nope", "{}"); code != http.StatusNotFound {
		t.Fatalf("rest unknown tool: %d", code)
	}
	if code, out := rest(token, http.MethodPost, "/ai/tools/check_template", `{"template":"<script>x</script>"}`); code != http.StatusUnprocessableEntity || out["error"] == nil {
		t.Fatalf("rest bad template: %d %v", code, out)
	}
	if code, out := rest(token, http.MethodPost, "/ai/tools/save_design", `{"sections":{"`+section+`":"<p>{{ store.name }} rest</p>"}}`); code != http.StatusOK ||
		!strings.Contains(out["result"].(map[string]any)["previewUrl"].(string), "?preview=") {
		t.Fatalf("rest save: %d %v", code, out)
	}
	if code, out := rest(token, http.MethodPost, "/ai/tools/get_design", ""); code != http.StatusOK || out["result"].(map[string]any)["draft"] == nil {
		t.Fatalf("rest get: %d %v", code, out)
	}
}

// A missing or unknown token answers 401 with the connect message as JSON; a failed lookup
// (here: a request whose context is already dead) answers 500 instead of calling the tool bad.
func TestMCPTokenFailures(t *testing.T) {
	pool := testdb.Open(t)
	r := chi.NewRouter()
	NewServer(NewTokens(pool), themes.NewDesigns(pool), catalog.NewPGStore(pool), "cocoorders.com").Routes(r)
	body := `{"jsonrpc":"2.0","id":1,"method":"tools/list"}`

	for name, tok := range map[string]string{"no header": "", "unknown": "coco_ai_unknown"} {
		req := httptest.NewRequest(http.MethodPost, "/mcp", strings.NewReader(body))
		if tok != "" {
			req.Header.Set("Authorization", "Bearer "+tok)
		}
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("%s: %d", name, rec.Code)
		}
		if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
			t.Fatalf("%s: content type %q", name, ct)
		}
		if !strings.Contains(rec.Body.String(), "اربط الأداة") {
			t.Fatalf("%s: %s", name, rec.Body.String())
		}
	}

	dead, cancel := context.WithCancel(context.Background())
	cancel()
	req := httptest.NewRequest(http.MethodPost, "/mcp", strings.NewReader(body)).WithContext(dead)
	req.Header.Set("Authorization", "Bearer coco_ai_unknown")
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("failed lookup answered %d: %s", rec.Code, rec.Body.String())
	}
}

// The owner connects and removes an AI tool: the token is shown once, the list never carries it
// and says when it was used, another store's owner can neither see nor remove it, and a removed
// token stops opening the store.
func TestAITokensAdmin(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	newOwner := func(slug string) auth.User {
		t.Helper()
		u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, slug, "المالك", "", slug+"@example.com", "hash")
		if err != nil {
			t.Fatal(err)
		}
		return u
	}
	owner, other := newOwner("ai-tok-"+suffix), newOwner("ai-oth-"+suffix)
	tokens := NewTokens(pool)
	r := chi.NewRouter()
	r.Group(func(r chi.Router) {
		r.Use(auth.RequireAuth(appSecret))
		tokens.AdminRoutes(r)
	})
	call := func(u auth.User, method, path, body string) *httptest.ResponseRecorder {
		t.Helper()
		tok, err := auth.SignJWT(appSecret, auth.Claims{UserID: u.ID.String(), TenantID: u.TenantID.String(), Role: u.Role, Name: u.Name}, time.Hour, time.Now())
		if err != nil {
			t.Fatal(err)
		}
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Authorization", "Bearer "+tok)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}

	if rec := call(owner, http.MethodPost, "/ai-tools", `{"name":"  "}`); rec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("empty name: %d", rec.Code)
	}
	if _, err := pool.Exec(ctx, `UPDATE tenants SET paid_until = NULL WHERE id = $1`, owner.TenantID); err != nil { // the free week ended
		t.Fatal(err)
	}
	if rec := call(owner, http.MethodPost, "/ai-tools", `{"name":"ChatGPT"}`); rec.Code != http.StatusForbidden {
		t.Fatalf("not subscribed: %d", rec.Code)
	}
	if _, err := pool.Exec(ctx, `UPDATE tenants SET paid_until = NOW() + INTERVAL '1 year', period_kind = 'paid' WHERE id = $1`, owner.TenantID); err != nil {
		t.Fatal(err)
	}
	rec := call(owner, http.MethodPost, "/ai-tools", `{"name":"ChatGPT"}`)
	if rec.Code != http.StatusCreated {
		t.Fatalf("create: %d %s", rec.Code, rec.Body.String())
	}
	var res struct {
		Data Token `json:"data"`
	}
	if err := json.NewDecoder(rec.Body).Decode(&res); err != nil {
		t.Fatal(err)
	}
	created := res.Data
	if !strings.HasPrefix(created.Token, "coco_ai_") || len(created.Token) < 40 ||
		created.TokenEnd != created.Token[len(created.Token)-4:] || created.ID == "" || created.CreatedAt.IsZero() {
		t.Fatalf("created token: %+v", created)
	}
	if tid, live, err := tokens.Tenant(ctx, created.Token); err != nil || tid != owner.TenantID || !live {
		t.Fatalf("created token does not open the store: %v %v", tid, err)
	}

	list := func(u auth.User) []Token {
		t.Helper()
		rec := call(u, http.MethodGet, "/ai-tools", "")
		if rec.Code != http.StatusOK {
			t.Fatalf("list: %d", rec.Code)
		}
		var out struct {
			Data []Token `json:"data"`
		}
		if err := json.NewDecoder(rec.Body).Decode(&out); err != nil {
			t.Fatal(err)
		}
		return out.Data
	}
	if got := list(owner); len(got) != 1 || got[0].Token != "" || got[0].TokenEnd != created.TokenEnd || got[0].LastUsedAt == nil {
		t.Fatalf("owner's list: %+v", got)
	}
	if got := list(other); len(got) != 0 {
		t.Fatalf("another store sees the tool: %+v", got)
	}
	if rec := call(other, http.MethodDelete, "/ai-tools/"+created.ID, ""); rec.Code != http.StatusNotFound {
		t.Fatalf("another store removes the tool: %d", rec.Code)
	}
	if rec := call(owner, http.MethodDelete, "/ai-tools/"+created.ID, ""); rec.Code != http.StatusNoContent {
		t.Fatalf("delete: %d", rec.Code)
	}
	if rec := call(owner, http.MethodDelete, "/ai-tools/"+created.ID, ""); rec.Code != http.StatusNotFound {
		t.Fatalf("delete twice: %d", rec.Code)
	}
	if rec := call(owner, http.MethodDelete, "/ai-tools/not-a-uuid", ""); rec.Code != http.StatusNotFound {
		t.Fatalf("malformed id: %d", rec.Code)
	}
	if _, _, err := tokens.Tenant(ctx, created.Token); !errors.Is(err, ErrUnknownToken) {
		t.Fatalf("removed token still opens the store: %v", err)
	}

	// A drafts-only tool never publishes or deletes; a token idle for 90 days stops by itself.
	rec = call(owner, http.MethodPost, "/ai-tools", `{"name":"Claude","canPublish":false}`)
	if err := json.NewDecoder(rec.Body).Decode(&res); err != nil || rec.Code != http.StatusCreated {
		t.Fatalf("drafts-only: %d %v", rec.Code, err)
	}
	tid, live, err := tokens.Tenant(ctx, res.Data.Token)
	if err != nil || live {
		t.Fatalf("drafts-only token may publish: %v %v", live, err)
	}
	srv := &Server{}
	for name := range goesLive {
		if text, isErr := srv.callAs(ctx, tid, live, name, nil); !isErr || text != draftsOnlyMsg {
			t.Fatalf("%s ran for a drafts-only token: %s", name, text)
		}
	}
	if _, err := pool.Exec(ctx, `UPDATE ai_tool_tokens SET last_used_at = NOW() - INTERVAL '91 days' WHERE tenant_id = $1`, owner.TenantID); err != nil {
		t.Fatal(err)
	}
	if _, _, err := tokens.Tenant(ctx, res.Data.Token); !errors.Is(err, ErrUnknownToken) {
		t.Fatalf("an idle token still opens the store: %v", err)
	}
}
