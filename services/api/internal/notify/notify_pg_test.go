package notify

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/platform/db"
	"coco/services/api/internal/platform/testdb"
)

// Each page reads only its own notifications and the unread count of every page; marking a page
// read leaves the others.
func TestNotificationsByPage(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	tid := uuid.New()
	if _, err := pool.Exec(ctx, `INSERT INTO tenants (id, slug, name) VALUES ($1, $2, 'متجر')`, tid, "nt-"+tid.String()[:8]); err != nil {
		t.Fatal(err)
	}
	for _, link := range []string{"/orders/1", "/orders/2?tab=x", "/channels?platform=meta", ""} {
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error { return AddInTx(ctx, tx, tid, KindChannel, "t", "", link, "") }); err != nil {
			t.Fatal(err)
		}
	}
	tok, err := auth.SignJWT("s", auth.Claims{UserID: uuid.NewString(), TenantID: tid.String(), Role: "owner"}, time.Hour, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	h := NewHandler(pool)
	call := func(f http.HandlerFunc, method, path, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Authorization", "Bearer "+tok)
		rec := httptest.NewRecorder()
		auth.RequireAuth("s")(f).ServeHTTP(rec, req)
		return rec
	}
	type answer struct {
		Data   []Notification
		Unread int
		ByPage map[string]int
	}
	list := func(page string) answer {
		var a answer
		if err := json.NewDecoder(call(h.list, http.MethodGet, "/notifications?page="+page, "").Body).Decode(&a); err != nil {
			t.Fatal(err)
		}
		return a
	}
	a := list("orders")
	if len(a.Data) != 2 || a.Unread != 4 || a.ByPage["orders"] != 2 || a.ByPage["channels"] != 1 || a.ByPage["home"] != 1 {
		t.Fatalf("orders page: %+v", a)
	}
	if rec := call(h.read, http.MethodPost, "/notifications/read", `{"page":"orders"}`); rec.Code != http.StatusNoContent {
		t.Fatalf("read: %d", rec.Code)
	}
	if a := list(""); len(a.Data) != 4 || a.Unread != 2 || a.ByPage["orders"] != 0 {
		t.Fatalf("after read: %+v", a)
	}
}
