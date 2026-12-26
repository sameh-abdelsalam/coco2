package notify

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
	"coco/services/api/internal/platform/testdb"
)

// Every kind a member may see sits in exactly one tab of the notifications page.
func TestEveryKindHasOneGroup(t *testing.T) {
	seen := map[string]int{}
	for _, kinds := range groups {
		for _, k := range kinds {
			seen[k]++
		}
	}
	all := events.NoticeKinds(func(string) bool { return true })
	for _, k := range all {
		if seen[k] != 1 {
			t.Errorf("%s is in %d groups", k, seen[k])
		}
	}
	if len(seen) != len(all) {
		t.Errorf("%d kinds in the groups, %d with a permission", len(seen), len(all))
	}
}

// Each tab reads only its own kinds, with the unread count of every page (side menu) and tab; marking
// a tab read leaves the others.
func TestNotificationsByGroup(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	tid := uuid.New()
	if _, err := pool.Exec(ctx, `INSERT INTO tenants (id, slug, name) VALUES ($1, $2, 'متجر')`, tid, "nt-"+tid.String()[:8]); err != nil {
		t.Fatal(err)
	}
	for _, n := range [][2]string{{KindStoreOrder, "/orders/1"}, {KindOrderFailed, "/orders/2?tab=x"}, {KindChannel, "/channels?platform=meta"}, {KindBilling, ""}} {
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error { return AddInTx(ctx, tx, tid, n[0], "t", "", n[1], "") }); err != nil {
			t.Fatal(err)
		}
	}
	sign := func() string {
		var uid uuid.UUID
		if err := pool.QueryRow(ctx, `INSERT INTO users (tenant_id, name, password_hash, role) VALUES ($1, 'عضو', 'hash', 'owner') RETURNING id`, tid).Scan(&uid); err != nil {
			t.Fatal(err)
		}
		tok, err := auth.SignJWT("s", auth.Claims{UserID: uid.String(), TenantID: tid.String(), Role: "owner"}, time.Hour, time.Now())
		if err != nil {
			t.Fatal(err)
		}
		return tok
	}
	tok := sign()
	h := NewHandler(pool)
	call := func(f http.HandlerFunc, method, path, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Authorization", "Bearer "+tok)
		rec := httptest.NewRecorder()
		auth.RequireAuth("s")(f).ServeHTTP(rec, req)
		return rec
	}
	type answer struct {
		Data    []Notification
		Unread  int
		ByPage  map[string]int
		ByGroup map[string]int
		More    bool
	}
	list := func(group string) answer {
		var a answer
		if err := json.NewDecoder(call(h.list, http.MethodGet, "/notifications?group="+group, "").Body).Decode(&a); err != nil {
			t.Fatal(err)
		}
		return a
	}
	a := list("orders")
	if len(a.Data) != 2 || a.Unread != 4 || a.ByPage["orders"] != 2 || a.ByPage["channels"] != 1 || a.ByPage["home"] != 1 || a.ByGroup["orders"] != 2 || a.ByGroup["errors"] != 1 {
		t.Fatalf("orders tab: %+v", a)
	}
	if rec := call(h.read, http.MethodPost, "/notifications/read", `{"group":"orders"}`); rec.Code != http.StatusNoContent {
		t.Fatalf("read: %d", rec.Code)
	}
	if a := list(""); len(a.Data) != 4 || a.Unread != 2 || a.ByPage["orders"] != 0 {
		t.Fatalf("after read: %+v", a)
	}
	if a := list("nothing"); len(a.Data) != 0 {
		t.Fatalf("an unknown tab shows nothing: %+v", a)
	}
	// Each member reads for themself: another one still has all 4 unread (owner, 2026-12-14).
	mine := tok
	tok = sign()
	if a := list(""); a.Unread != 4 || a.Data[0].ReadAt != nil {
		t.Fatalf("another member: %+v", a)
	}
	// One by id, then the older page: before=<id> returns only older ones.
	first := list("").Data
	if rec := call(h.read, http.MethodPost, "/notifications/read", `{"ids":[`+strconv.FormatInt(first[0].ID, 10)+`]}`); rec.Code != http.StatusNoContent {
		t.Fatalf("read one: %d", rec.Code)
	}
	if a := list(""); a.Unread != 3 || a.More {
		t.Fatalf("after reading one: %+v", a)
	}
	var older answer
	if err := json.NewDecoder(call(h.list, http.MethodGet, "/notifications?before="+strconv.FormatInt(first[1].ID, 10), "").Body).Decode(&older); err != nil {
		t.Fatal(err)
	}
	if len(older.Data) != 2 || older.Data[0].ID != first[2].ID {
		t.Fatalf("older page: %+v", older)
	}
	tok = mine
	if a := list(""); a.Unread != 2 {
		t.Fatalf("first member unchanged: %+v", a)
	}
	// Opening a record reads its own notifications: by link (a product's edit address too), or by the
	// ref of an order whose notice opens the suspect orders. Another record's stay unread.
	tok = sign()
	for _, n := range [][2]string{{"/products/p1/edit", ""}, {"/suspect-orders", "order:o9:created"}, {"/suspect-orders", "order:o8:created"}} {
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error { return AddInTx(ctx, tx, tid, KindStoreOrder, "t", "", n[0], n[1]) }); err != nil {
			t.Fatal(err)
		}
	}
	for _, record := range []string{"/orders/2", "/products/p1", "/orders/o9"} {
		if rec := call(h.read, http.MethodPost, "/notifications/read", `{"record":"`+record+`"}`); rec.Code != http.StatusNoContent {
			t.Fatalf("read %s: %d", record, rec.Code)
		}
	}
	if a := list(""); a.Unread != 4 || a.ByPage["orders"] != 1 || a.ByPage["products"] != 0 || a.ByPage["suspect-orders"] != 1 {
		t.Fatalf("after opening records: %+v", a)
	}
}

// Cleanup deletes a notification read by someone after 90 days and any one after 180, and keeps the rest.
func TestCleanup(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	tid := uuid.New()
	if _, err := pool.Exec(ctx, `INSERT INTO tenants (id, slug, name) VALUES ($1, $2, 'متجر')`, tid, "nc-"+tid.String()[:8]); err != nil {
		t.Fatal(err)
	}
	add := func(daysAgo int, read bool) {
		err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			var id int64
			if err := tx.QueryRow(ctx, `INSERT INTO notifications (tenant_id, kind, title, created_at) VALUES ($1, 'channel', 't', NOW() - make_interval(days => $2)) RETURNING id`,
				tid, daysAgo).Scan(&id); err != nil {
				return err
			}
			if !read {
				return nil
			}
			var uid uuid.UUID
			if err := tx.QueryRow(ctx, `INSERT INTO users (tenant_id, name, password_hash, role) VALUES ($1, 'عضو', 'hash', 'employee') RETURNING id`, tid).Scan(&uid); err != nil {
				return err
			}
			_, err := tx.Exec(ctx, `INSERT INTO notification_reads (notification_id, user_id, tenant_id) VALUES ($1, $2, $3)`, id, uid, tid)
			return err
		})
		if err != nil {
			t.Fatal(err)
		}
	}
	add(100, true)  // read, older than 90 days: deleted
	add(100, false) // unread, younger than 180: kept
	add(200, false) // older than 180: deleted
	add(10, true)   // recent: kept
	if err := Cleanup(ctx, pool); err != nil {
		t.Fatal(err)
	}
	var left int
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT COUNT(*) FROM notifications WHERE tenant_id = $1`, tid).Scan(&left)
	}); err != nil {
		t.Fatal(err)
	}
	if left != 2 {
		t.Fatalf("left %d, want 2", left)
	}
}
