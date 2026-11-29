package mcp

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/catalog"
	"koko/services/api/internal/platform/testdb"
	"koko/services/api/internal/themes"
)

// An AI tool with the store's token lists the tools, a design with a script is refused with the
// reason, and a clean design is saved; a call without a token is refused.
func TestMCP(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "ai-"+suffix, "المالك", "ai-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	token := "koko_ai_test_" + suffix
	if _, err := pool.Exec(ctx, `INSERT INTO ai_tool_tokens (tenant_id, name, token_hash, token_end) VALUES ($1, 'ChatGPT', $2, 'test')`, u.TenantID, hashToken(token)); err != nil {
		t.Fatal(err)
	}
	designs := themes.NewDesigns(pool)
	r := chi.NewRouter()
	NewServer(NewTokens(pool), designs, catalog.NewPGStore(pool), "kokoorders.online").Routes(r)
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
	_, out := rpc(token, "tools/list", nil)
	if tools := out["result"].(map[string]any)["tools"].([]any); len(tools) != 7 {
		t.Fatalf("tools: %v", out)
	}
	section := themes.SectionOrder[0]
	_, out = rpc(token, "tools/call", map[string]any{"name": "save_design", "arguments": map[string]any{"sections": map[string]string{section: "<script>alert(1)</script>"}}})
	if res := out["result"].(map[string]any); res["isError"] != true {
		t.Fatalf("script accepted: %v", out)
	}
	_, out = rpc(token, "tools/call", map[string]any{"name": "save_design", "arguments": map[string]any{"sections": map[string]string{section: "<h1>{{ store.name }}</h1>"}, "style": "h1{color:#000}"}})
	if res := out["result"].(map[string]any); res["isError"] != false {
		t.Fatalf("clean design refused: %v", out)
	}
	d, err := designs.Get(ctx, u.TenantID)
	if err != nil || !strings.Contains(d.Sections[section], "store.name") || d.Style != "h1{color:#000}" {
		t.Fatalf("saved design: %+v %v", d, err)
	}
}
