package managerauth

import (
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
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/db"
	"koko/services/api/internal/platform/testdb"
)

// Tests against a real PostgreSQL. Skipped without TEST_DATABASE_URL.

const appSecret = "0123456789abcdef0123456789abcdef"

type fixture struct {
	store    *Store
	now      time.Time
	tid      uuid.UUID
	owner    auth.User
	employee auth.User
}

func (f *fixture) tick(d time.Duration) { f.now = f.now.Add(d) }

func newFixture(t *testing.T) *fixture {
	t.Helper()
	pool := testdb.Open(t)
	s, err := NewStore(pool, appSecret)
	if err != nil {
		t.Fatal(err)
	}
	f := &fixture{store: s, now: t0}
	s.SetClock(func() time.Time { return f.now })
	f.tid, f.owner, f.employee = newTenant(t, f)
	return f
}

// newTenant registers a store with its owner and one employee.
func newTenant(t *testing.T, f *fixture) (uuid.UUID, auth.User, auth.User) {
	t.Helper()
	ctx := context.Background()
	as := auth.NewPGStore(f.store.pool)
	suffix := uuid.NewString()[:8]
	owner, err := as.RegisterTenantAndOwner(ctx, "متجر "+suffix, "ma-"+suffix, "المالك "+suffix, "owner-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	emp, err := as.CreateEmployee(ctx, owner.TenantID, "موظف "+suffix, "emp-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	return owner.TenantID, owner, emp
}

// link connects a manager's authenticator and returns its secret.
func (f *fixture) link(t *testing.T, tid uuid.UUID, m auth.User) string {
	t.Helper()
	p := Person{UserID: m.ID, Name: m.Name}
	secret, uri, err := f.store.StartSetup(context.Background(), tid, p)
	if err != nil || !strings.HasPrefix(uri, "otpauth://totp/") {
		t.Fatalf("start setup: %q %v", uri, err)
	}
	d, err := f.store.ConfirmSetup(context.Background(), tid, p, codeAt(t, secret, f.now))
	if err != nil || !d.Accepted() {
		t.Fatalf("confirm setup: %+v %v", d, err)
	}
	f.tick(Period * time.Second) // the setup code is used; the next approval gets a fresh one
	return secret
}

func (f *fixture) approve(t *testing.T, tid uuid.UUID, code string) Decision {
	t.Helper()
	return f.approveAs(t, tid, Person{UserID: f.employee.ID, Name: f.employee.Name}, ActionOrderDelete, code)
}

func (f *fixture) approveAs(t *testing.T, tid uuid.UUID, by Person, action Action, code string) Decision {
	t.Helper()
	d, err := f.store.Approve(context.Background(), tid, by, Request{Action: action, EntityID: "order-1", Code: code})
	if err != nil {
		t.Fatal(err)
	}
	return d
}

func TestSetupStoresSecretEncryptedOnce(t *testing.T) {
	f := newFixture(t)
	ctx := context.Background()
	p := Person{UserID: f.owner.ID, Name: f.owner.Name}
	secret, _, err := f.store.StartSetup(ctx, f.tid, p)
	if err != nil {
		t.Fatal(err)
	}
	var enc []byte
	err = db.WithTenantTx(ctx, f.store.pool, f.tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT secret_enc FROM manager_totp WHERE tenant_id = $1 AND user_id = $2`, f.tid, f.owner.ID).Scan(&enc)
	})
	if err != nil || strings.Contains(string(enc), secret) {
		t.Fatalf("secret not encrypted at rest (%v)", err)
	}
	// A wrong first code does not activate; the right one does; starting again is refused.
	if d, _ := f.store.ConfirmSetup(ctx, f.tid, p, "000000"); d.Accepted() && codeAt(t, secret, f.now) != "000000" {
		t.Fatal("wrong setup code accepted")
	}
	if d, err := f.store.ConfirmSetup(ctx, f.tid, p, codeAt(t, secret, f.now)); err != nil || !d.Accepted() {
		t.Fatalf("setup code refused: %+v %v", d, err)
	}
	if _, _, err := f.store.StartSetup(ctx, f.tid, p); !errors.Is(err, ErrAlreadyActive) {
		t.Fatalf("start setup on an active link: %v", err)
	}
	list, _ := f.store.Managers(ctx, f.tid)
	if len(list) != 1 || list[0].Status != "active" {
		t.Fatalf("managers = %+v", list)
	}
	// The owner unlinks: the store falls back to the PIN, and the owner can link again.
	if err := f.store.Reset(ctx, f.tid, p, f.owner.ID); err != nil {
		t.Fatal(err)
	}
	if d := f.approve(t, f.tid, ""); !d.Fallback {
		t.Fatalf("after reset: %+v, want fallback", d)
	}
	if err := f.store.Reset(ctx, f.tid, p, f.owner.ID); !errors.Is(err, ErrNotLinked) {
		t.Fatalf("second reset: %v", err)
	}
}

func TestApproveCodes(t *testing.T) {
	f := newFixture(t)
	if d := f.approve(t, f.tid, "123456"); !d.Fallback {
		t.Fatalf("no manager linked: %+v, want fallback", d)
	}
	secret := f.link(t, f.tid, f.owner)

	if d := f.approve(t, f.tid, ""); d.Result != ResultRejected || d.Reason != ReasonMissing {
		t.Fatalf("missing code: %+v", d)
	}
	code := codeAt(t, secret, f.now)
	if d := f.approve(t, f.tid, code); !d.Accepted() || d.Manager.UserID != f.owner.ID {
		t.Fatalf("right code: %+v", d)
	}
	// The same employee may use it again for the same kind of action (a batch of deletes) ...
	if d := f.approve(t, f.tid, code); !d.Accepted() {
		t.Fatalf("same code, same employee and action: %+v", d)
	}
	// ... but not for another action, and no other employee may use it.
	emp := Person{UserID: f.employee.ID, Name: f.employee.Name}
	if d := f.approveAs(t, f.tid, emp, ActionProductDelete, code); d.Reason != ReasonReused {
		t.Fatalf("same code for another action: %+v", d)
	}
	other := Person{UserID: uuid.New(), Name: "موظف آخر"}
	if d := f.approveAs(t, f.tid, other, ActionOrderDelete, code); d.Reason != ReasonReused {
		t.Fatalf("same code by another employee: %+v", d)
	}
	f.tick(30 * time.Second)
	if d := f.approve(t, f.tid, codeAt(t, secret, f.now.Add(-90*time.Second))); d.Reason != ReasonWrong {
		t.Fatalf("old code: %+v", d)
	}
	wrong := "000000"
	if codeAt(t, secret, f.now) == wrong {
		wrong = "111111"
	}
	if d := f.approve(t, f.tid, wrong); d.Result != ResultRejected || d.Reason != ReasonWrong {
		t.Fatalf("wrong code: %+v", d)
	}
	if d := f.approve(t, f.tid, codeAt(t, secret, f.now)); !d.Accepted() {
		t.Fatalf("next code: %+v", d)
	}
}

func TestLockAfterFiveWrongCodes(t *testing.T) {
	f := newFixture(t)
	secret := f.link(t, f.tid, f.owner)
	wrong := "000000"
	for i := 1; i <= MaxAttempts; i++ {
		if codeAt(t, secret, f.now) == wrong {
			f.tick(Period * time.Second)
		}
		d := f.approve(t, f.tid, wrong)
		want := ResultRejected
		if i == MaxAttempts {
			want = ResultLocked
		}
		if d.Result != want {
			t.Fatalf("attempt %d: %+v, want %s", i, d, want)
		}
	}
	f.tick(Period * time.Second)
	if d := f.approve(t, f.tid, codeAt(t, secret, f.now)); d.Result != ResultLocked {
		t.Fatalf("right code while locked: %+v", d)
	}
	f.tick(LockWindow)
	if d := f.approve(t, f.tid, codeAt(t, secret, f.now)); !d.Accepted() {
		t.Fatalf("right code after the lock: %+v", d)
	}
}

// Any active manager's code is enough; a locked manager does not lock the other.
func TestTwoManagers(t *testing.T) {
	f := newFixture(t)
	secretA := f.link(t, f.tid, f.owner)
	ctx := context.Background()
	second, err := auth.NewPGStore(f.store.pool).CreateEmployee(ctx, f.tid, "مدير ثان", "m2-"+uuid.NewString()[:8]+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	secretB := f.link(t, f.tid, second)
	if d := f.approve(t, f.tid, codeAt(t, secretB, f.now)); !d.Accepted() || d.Manager.UserID != second.ID {
		t.Fatalf("second manager's code: %+v", d)
	}
	if d := f.approve(t, f.tid, codeAt(t, secretA, f.now)); !d.Accepted() || d.Manager.UserID != f.owner.ID {
		t.Fatalf("first manager's code: %+v", d)
	}
}

func TestStoresAreIsolated(t *testing.T) {
	f := newFixture(t)
	secretA := f.link(t, f.tid, f.owner)
	tidB, ownerB, _ := newTenant(t, f)
	if d := f.approve(t, tidB, codeAt(t, secretA, f.now)); !d.Fallback {
		t.Fatalf("store B without a manager: %+v, want fallback", d)
	}
	f.link(t, tidB, ownerB)
	if d := f.approve(t, tidB, codeAt(t, secretA, f.now)); d.Accepted() {
		t.Fatalf("store A's manager code approved an action in store B: %+v", d)
	}
	page, err := f.store.Audit(context.Background(), tidB, 1, 0)
	if err != nil {
		t.Fatal(err)
	}
	for _, e := range page.Data {
		if e.ManagerUserID != nil && *e.ManagerUserID == f.owner.ID {
			t.Fatal("store B's audit shows store A's manager")
		}
	}
	a, _ := f.store.Managers(context.Background(), f.tid)
	b, _ := f.store.Managers(context.Background(), tidB)
	if len(a) != 1 || len(b) != 1 || a[0].UserID == b[0].UserID {
		t.Fatalf("managers leak across stores: %+v %+v", a, b)
	}
}

func TestAuditLog(t *testing.T) {
	f := newFixture(t)
	secret := f.link(t, f.tid, f.owner)
	code := codeAt(t, secret, f.now)
	f.approve(t, f.tid, "")
	f.tick(time.Second)
	f.approve(t, f.tid, code)
	f.tick(time.Second)
	f.approveAs(t, f.tid, Person{UserID: f.employee.ID, Name: f.employee.Name}, ActionProductDelete, code) // reused

	page, err := f.store.Audit(context.Background(), f.tid, 1, 0)
	if err != nil {
		t.Fatal(err)
	}
	if page.Total != 4 || page.PageSize != AuditPageSize || len(page.Data) != 4 {
		t.Fatalf("audit page: total %d size %d rows %d", page.Total, page.PageSize, len(page.Data))
	}
	newest, accepted, enable := page.Data[0], page.Data[1], page.Data[3]
	if newest.Reason != ReasonReused || newest.Result != ResultRejected {
		t.Errorf("newest line: %+v", newest)
	}
	if accepted.Result != ResultAccepted || accepted.Action != string(ActionOrderDelete) || accepted.ActionLabel != "حذف طلب" ||
		accepted.EntityType != "order" || accepted.EntityID != "order-1" || accepted.ActorName != f.employee.Name ||
		accepted.ManagerUserID == nil || *accepted.ManagerUserID != f.owner.ID || accepted.ManagerName != f.owner.Name {
		t.Errorf("accepted line: %+v", accepted)
	}
	if enable.Action != string(ActionManagerEnable) || enable.Result != ResultAccepted {
		t.Errorf("setup line: %+v", enable)
	}
	raw, _ := json.Marshal(page)
	if strings.Contains(string(raw), code) || strings.Contains(string(raw), secret) {
		t.Error("the audit log holds a code or the secret")
	}
	if p, _ := f.store.Audit(context.Background(), f.tid, 2, 3); len(p.Data) != 1 || p.Page != 2 {
		t.Errorf("page 2 of 3: %+v", p)
	}
	if p, _ := f.store.Audit(context.Background(), f.tid, 1, 5000); p.PageSize != AuditMaxPageSize {
		t.Errorf("page size capped at %d, got %d", AuditMaxPageSize, p.PageSize)
	}
	f.tick(time.Second)
	if err := f.store.Reset(context.Background(), f.tid, Person{UserID: f.owner.ID, Name: f.owner.Name}, f.owner.ID); err != nil {
		t.Fatal(err)
	}
	if p, _ := f.store.Audit(context.Background(), f.tid, 1, 1); p.Data[0].Action != string(ActionManagerReset) {
		t.Errorf("reset not audited: %+v", p.Data[0])
	}
}

// fakePIN stands in for the owner PIN check (auth.Handler.CheckOwnerPIN).
type fakePIN struct{}

func (fakePIN) CheckOwnerPIN(r *http.Request, pin string) error {
	c, _ := auth.ClaimsFromContext(r.Context())
	switch {
	case c.Role == "owner":
		return nil
	case pin == "":
		return auth.ErrPINRequired
	case pin != "1234":
		return auth.ErrPINWrong
	}
	return nil
}

// router mounts the gate in front of a stub for every protected route.
func (f *fixture) router() http.Handler {
	r := chi.NewRouter()
	r.Route("/api/v1/admin", func(r chi.Router) {
		r.Use(auth.RequireAuth(appSecret))
		r.Use(NewGate(f.store, fakePIN{}, "/api/v1/admin").Middleware)
		ok := func(w http.ResponseWriter, r *http.Request) {
			a, _ := auth.ApprovalFrom(r.Context())
			_ = json.NewEncoder(w).Encode(a)
		}
		for _, p := range Protected {
			r.Method(p.Method, p.Pattern, http.HandlerFunc(ok))
		}
	})
	return r
}

func (f *fixture) call(t *testing.T, h http.Handler, u auth.User, method, path string, headers map[string]string) (int, string) {
	t.Helper()
	tok, err := auth.SignJWT(appSecret, auth.Claims{UserID: u.ID.String(), TenantID: u.TenantID.String(), Role: u.Role, Name: u.Name}, time.Hour, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(method, path, nil)
	req.Header.Set("Authorization", "Bearer "+tok)
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec.Code, rec.Body.String()
}

// protectedCalls is one request per protected action.
func protectedCalls() [][2]string {
	var out [][2]string
	for _, p := range Protected {
		path := strings.ReplaceAll(p.Pattern, "{id}", "rec-1")
		if p.Steps == nil {
			out = append(out, [2]string{p.Method, "/api/v1/admin" + path})
		}
		for step := range p.Steps {
			out = append(out, [2]string{p.Method, "/api/v1/admin" + strings.ReplaceAll(path, "{action}", step)})
		}
	}
	return out
}

func TestEveryProtectedActionNeedsACode(t *testing.T) {
	f := newFixture(t)
	h := f.router()
	secret := f.link(t, f.tid, f.owner)
	for _, c := range protectedCalls() {
		status, body := f.call(t, h, f.employee, c[0], c[1], nil)
		if status != http.StatusForbidden || !strings.Contains(body, "manager_code_required") {
			t.Errorf("%s %s without a code: %d %s", c[0], c[1], status, body)
		}
		status, body = f.call(t, h, f.employee, c[0], c[1], map[string]string{PINHeader: "1234"})
		if status != http.StatusForbidden {
			t.Errorf("%s %s with only the PIN while codes are on: %d %s", c[0], c[1], status, body)
		}
		status, body = f.call(t, h, f.employee, c[0], c[1], map[string]string{CodeHeader: codeAt(t, secret, f.now)})
		if status != http.StatusOK || !strings.Contains(body, f.owner.Name) || !strings.Contains(body, `"totp"`) {
			t.Errorf("%s %s with a code: %d %s", c[0], c[1], status, body)
		}
		f.tick(Period * time.Second)
	}
	// Wrong and locked answers.
	if status, body := f.call(t, h, f.employee, "DELETE", "/api/v1/admin/products/p1", map[string]string{CodeHeader: "abc"}); status != http.StatusUnprocessableEntity || !strings.Contains(body, MsgCodeWrong) {
		t.Errorf("wrong code: %d %s", status, body)
	}
	// Not protected: another order step, and the owner's own deletes.
	if status, _ := f.call(t, h, f.employee, "POST", "/api/v1/admin/orders/o1/actions/confirm", nil); status == http.StatusForbidden {
		t.Error("a normal order step asked for a code")
	}
	if status, _ := f.call(t, h, f.owner, "DELETE", "/api/v1/admin/orders/o1", nil); status != http.StatusOK {
		t.Errorf("owner's delete asked for a code: %d", status)
	}
	// Security settings need a code even from the owner once a manager is linked.
	if status, _ := f.call(t, h, f.owner, "PUT", "/api/v1/admin/pin", nil); status != http.StatusForbidden {
		t.Errorf("owner changed security settings without a code: %d", status)
	}
	if status, _ := f.call(t, h, f.owner, "PUT", "/api/v1/admin/pin", map[string]string{CodeHeader: codeAt(t, secret, f.now)}); status != http.StatusOK {
		t.Errorf("owner with a code: %d", status)
	}
}

func TestLockedAnswer(t *testing.T) {
	f := newFixture(t)
	h := f.router()
	secret := f.link(t, f.tid, f.owner)
	wrong := "000000"
	for range MaxAttempts {
		if codeAt(t, secret, f.now) == wrong {
			f.tick(Period * time.Second)
		}
		f.call(t, h, f.employee, "DELETE", "/api/v1/admin/customers/c1", map[string]string{CodeHeader: wrong})
	}
	f.tick(Period * time.Second)
	status, body := f.call(t, h, f.employee, "DELETE", "/api/v1/admin/customers/c1", map[string]string{CodeHeader: codeAt(t, secret, f.now)})
	if status != http.StatusForbidden || !strings.Contains(body, "manager_code_locked") {
		t.Fatalf("right code while locked: %d %s", status, body)
	}
}

// A store with no linked manager keeps the owner's PIN for every protected action.
func TestFallbackToOwnerPIN(t *testing.T) {
	f := newFixture(t)
	h := f.router()
	for _, c := range protectedCalls() {
		if status, body := f.call(t, h, f.employee, c[0], c[1], nil); status != http.StatusForbidden || !strings.Contains(body, "pin_required") {
			t.Errorf("%s %s without the PIN: %d %s", c[0], c[1], status, body)
		}
		if status, body := f.call(t, h, f.employee, c[0], c[1], map[string]string{PINHeader: "1234"}); status != http.StatusOK || !strings.Contains(body, `"pin"`) {
			t.Errorf("%s %s with the PIN: %d %s", c[0], c[1], status, body)
		}
	}
	page, _ := f.store.Audit(context.Background(), f.tid, 1, 0)
	if page.Total != 0 {
		t.Errorf("PIN fallback wrote %d audit lines", page.Total)
	}
}

// After the gate approves, the handlers' own PIN check (order steps and delete) passes.
func TestApprovalSatisfiesOwnerPINCheck(t *testing.T) {
	h := auth.NewHandler(nil, nil, nil, appSecret, time.Hour)
	r := httptest.NewRequest("DELETE", "/", nil)
	if err := h.CheckOwnerPIN(r, ""); !errors.Is(err, auth.ErrPINRequired) {
		t.Fatalf("no approval: %v", err)
	}
	r = r.WithContext(auth.WithApproval(r.Context(), auth.Approval{ManagerName: "م", Method: "totp"}))
	if err := h.CheckOwnerPIN(r, ""); err != nil {
		t.Fatalf("approved request: %v", err)
	}
}
