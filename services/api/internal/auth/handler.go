package auth

import (
	"context"
	"errors"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"

	"coco/services/api/internal/platform/egypt"
	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/platform/ratelimit"
)

var slugRe = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$`)

// reservedSlugs are names a store link cannot take: the shared store build keeps its own files
// under cocoorders.com/store/ (assets, images, fonts), and a few names would mislead customers.
var reservedSlugs = map[string]bool{
	"assets": true, "images": true, "fonts": true, "icons": true, "static": true,
	"api": true, "admin": true, "dashboard": true, "pay": true, "store": true, "coco": true,
	// Platform host names under the base domain, so no store subdomain can take them.
	"www": true, "mail": true, "stores": true, "staging": true,
}

// CleanHost is a host as typed or sent (any case, spaces, a port, the DNS root dot) in the one form
// every lookup compares: lower case, no port, no trailing dot.
func CleanHost(host string) string {
	h := strings.ToLower(strings.TrimSpace(host))
	if i := strings.LastIndexByte(h, ':'); i >= 0 && strings.Count(h, ":") == 1 {
		h = h[:i]
	}
	return strings.TrimSuffix(h, ".")
}

// SubdomainSlug reads the store link name from a platform subdomain (<slug>.<base>), an address
// every store also opens on. ok is false for any other host and for a reserved name.
func SubdomainSlug(host, base string) (slug string, ok bool) {
	slug, found := strings.CutSuffix(CleanHost(host), "."+strings.ToLower(base))
	if !found || base == "" || !slugRe.MatchString(slug) || reservedSlugs[slug] {
		return "", false
	}
	return slug, true
}

// Handler serves the sign-in routes (login, refresh, me), the sign-up code flow, password reset,
// and the older employee routes; the owner PIN is gone (2026-11-26).
type Handler struct {
	store   Store
	limiter ratelimit.Limiter
	secret  string
	jwtTTL  time.Duration

	// Sign-up and password reset by code (EnableSignup); off until set. mailer set: codes by email.
	signups SignupStore
	sender  CodeSender
	mailer  MailSender
	// onNewStore is told about every store created by sign-up (platform admin email).
	onNewStore func(storeName, slug, ownerName, phone string)
}

// OnNewStore sets what runs after a sign-up creates a store.
func (h *Handler) OnNewStore(fn func(storeName, slug, ownerName, phone string)) { h.onNewStore = fn }

func NewHandler(store Store, limiter ratelimit.Limiter, secret string, jwtTTL time.Duration) *Handler {
	return &Handler{
		store:   store,
		limiter: limiter,
		secret:  secret,
		jwtTTL:  jwtTTL,
	}
}

type registerReq struct {
	StoreName string `json:"storeName"`
	StoreSlug string `json:"storeSlug"`
	Name      string `json:"name"`
	Phone     string `json:"phone"`
	Email     string `json:"email"` // contact and payments (EasyKash), required at sign-up (owner 2026-12-08)
	Password  string `json:"password"`
}

type loginReq struct {
	Phone    string `json:"phone"`
	Password string `json:"password"`
}

func (h *Handler) Login(w http.ResponseWriter, r *http.Request) {
	if !h.allow(r, "login:"+r.RemoteAddr, 20, time.Minute) {
		httpx.Error(w, http.StatusTooManyRequests, "rate_limited", "محاولات تسجيل دخول كثيرة. انتظر دقيقة ثم حاول مجددًا.", nil)
		return
	}

	var req loginReq
	if err := httpx.DecodeJSON(r, &req, 32<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	req.Phone = egypt.SignInPhone(req.Phone)
	if h.loginLocked(r, req.Phone) {
		httpx.Error(w, http.StatusTooManyRequests, "login_locked", "محاولات خاطئة كثيرة على هذا الحساب من هذا الجهاز. انتظر 15 دقيقة أو استخدم «نسيت كلمة المرور».", nil)
		return
	}

	u, err := h.store.FindUserByPhone(r.Context(), req.Phone)
	if err != nil && !errors.Is(err, ErrNotFound) {
		// A broken lookup is not a wrong password: no lockout count, no misleading answer.
		httpx.Internal(w)
		return
	}
	if err != nil {
		h.loginWrong(r, req.Phone)
		// A missing number costs the same bcrypt work as a wrong password (audit A15), so the
		// answer time never tells which numbers have an account.
		VerifySecret(loginDummyHash, req.Password)
		httpx.Error(w, http.StatusUnauthorized, "invalid_credentials", "رقم الموبايل أو كلمة المرور غير صحيحة.", nil)
		return
	}
	if !u.Active || !VerifySecret(u.PasswordHash, req.Password) {
		h.loginWrong(r, req.Phone)
		httpx.Error(w, http.StatusUnauthorized, "invalid_credentials", "رقم الموبايل أو كلمة المرور غير صحيحة.", nil)
		return
	}
	if u.Suspended {
		httpx.Error(w, http.StatusForbidden, "store_suspended", SuspendedMsg, nil)
		return
	}

	now := time.Now()
	token, err := SignJWT(h.secret, Claims{
		UserID:   u.ID.String(),
		TenantID: u.TenantID.String(),
		Role:     u.Role,
		Name:     u.Name,
		Web:      len(devicesOf(r)) > 0,
	}, h.jwtTTL, now)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal_error", "حدث خطأ غير متوقع.", nil)
		return
	}

	h.loginClear(r, req.Phone)
	if err := h.signedIn(w, r, u.TenantID, u.ID, now); err != nil {
		httpx.Internal(w)
		return
	}
	setSession(w, r, token, h.jwtTTL)
	httpx.JSON(w, http.StatusOK, map[string]any{
		"token": token,
		"user":  u,
	})
}

func (h *Handler) Logout(w http.ResponseWriter, r *http.Request) {
	clearSession(w, r)
	w.WriteHeader(http.StatusNoContent)
}

// Refresh gives a signed-in user a fresh token with the full lifetime, so the dashboard stays signed
// in until the user signs out (owner, 2026-11-30). The user is read again: a removed or stopped
// account gets no new token.
func (h *Handler) Refresh(w http.ResponseWriter, r *http.Request) {
	c, _ := ClaimsFromContext(r.Context())
	if c.DeviceID != "" {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "هذا الطلب للوحة التحكم فقط.", nil)
		return
	}
	tid, err1 := uuid.Parse(c.TenantID)
	uid, err2 := uuid.Parse(c.UserID)
	if err1 != nil || err2 != nil {
		httpx.Error(w, http.StatusUnauthorized, "unauthorized", "بيانات الجلسة غير صالحة.", nil)
		return
	}
	u, err := h.store.FindUserByID(r.Context(), tid, uid)
	if err != nil && !errors.Is(err, ErrNotFound) {
		httpx.Internal(w) // a database error must not sign the user out
		return
	}
	if err != nil || !u.Active {
		httpx.Error(w, http.StatusUnauthorized, "unauthorized", "انتهت جلسة الدخول، يرجى تسجيل الدخول مجددًا.", nil)
		return
	}
	// A sign-in older than the last password change gets no new token.
	if refuseStale(w, r, h.store, c, tid) {
		return
	}
	token, err := SignJWT(h.secret, Claims{UserID: u.ID.String(), TenantID: u.TenantID.String(), Role: u.Role, Name: u.Name, Web: c.Web}, h.jwtTTL, time.Now())
	if err != nil {
		httpx.Internal(w)
		return
	}
	setSession(w, r, token, h.jwtTTL)
	httpx.JSON(w, http.StatusOK, map[string]any{"token": token})
}

func (h *Handler) Me(w http.ResponseWriter, r *http.Request) {
	c, _ := ClaimsFromContext(r.Context())
	tid, err1 := uuid.Parse(c.TenantID)
	uid, err2 := uuid.Parse(c.UserID)
	if err1 != nil || err2 != nil {
		httpx.Error(w, http.StatusUnauthorized, "unauthorized", "بيانات الجلسة غير صالحة.", nil)
		return
	}
	u, err := h.store.FindUserByID(r.Context(), tid, uid)
	if err != nil && !errors.Is(err, ErrNotFound) {
		httpx.Internal(w) // a database error must not sign the user out
		return
	}
	if err != nil {
		httpx.Error(w, http.StatusUnauthorized, "unauthorized", "الحساب غير موجود.", nil)
		return
	}
	// A stopped member is signed out at once, as on every admin route (audit A9), and so is a
	// sign-in older than the last password change.
	if refuseStale(w, r, h.store, c, tid) {
		return
	}
	if !u.Active {
		httpx.Error(w, http.StatusUnauthorized, "unauthorized", "تم إيقاف حسابك في هذا المتجر.", nil)
		return
	}
	// What the member may do, for the dashboard to show only that (the API checks every request).
	perms := []string{}
	if u.Role == "owner" {
		for _, p := range Permissions {
			perms = append(perms, p.Key)
		}
	} else if ps, ok := h.store.(PermissionStore); ok {
		if got, err := ps.PermissionsOf(r.Context(), tid, uid); err == nil || errors.Is(err, ErrSubscriptionEnded) {
			perms = got
		}
	}
	// The banner and lock screen of every member (owner 2026-12-11): when the free week or the
	// paid period ends, and whether the store ever paid.
	sub := map[string]any{"paidUntil": nil, "trial": false, "suspended": false}
	if ss, ok := h.store.(subscriptionReader); ok {
		if until, trial, suspended, err := ss.SubscriptionOf(r.Context(), tid); err == nil {
			sub["paidUntil"], sub["trial"], sub["suspended"] = until, trial, suspended
		}
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"user": u, "permissions": perms, "subscription": sub})
}

type subscriptionReader interface {
	SubscriptionOf(ctx context.Context, tid uuid.UUID) (*time.Time, bool, bool, error)
}

type createEmployeeReq struct {
	Name     string `json:"name"`
	Phone    string `json:"phone"`
	Password string `json:"password"`
}

func (h *Handler) ListEmployees(w http.ResponseWriter, r *http.Request) {
	c, _ := ClaimsFromContext(r.Context())
	tid, _ := uuid.Parse(c.TenantID)
	list, err := h.store.ListEmployees(r.Context(), tid)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal_error", "حدث خطأ غير متوقع.", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": list})
}

func (h *Handler) CreateEmployee(w http.ResponseWriter, r *http.Request) {
	c, _ := ClaimsFromContext(r.Context())
	tid, _ := uuid.Parse(c.TenantID)
	var req createEmployeeReq
	if err := httpx.DecodeJSON(r, &req, 32<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	req.Name = strings.TrimSpace(req.Name)
	req.Phone = egypt.SignInPhone(req.Phone)

	fields := map[string]string{}
	if req.Name == "" {
		fields["name"] = "اكتب اسم الموظف."
	}
	if !egypt.IsMobile(req.Phone) {
		fields["phone"] = PhoneError
	}
	if len(req.Password) < 8 || len(req.Password) > 72 {
		fields["password"] = "كلمة المرور يجب أن تكون من 8 إلى 72 حرفًا."
	}
	if len(fields) > 0 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", "يرجى مراجعة البيانات المدخلة.", fields)
		return
	}

	hash, err := HashSecret(req.Password)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal_error", "حدث خطأ غير متوقع.", nil)
		return
	}
	u, err := h.store.CreateEmployee(r.Context(), tid, req.Name, req.Phone, hash)
	if err != nil {
		if errors.Is(err, ErrPhoneExists) {
			httpx.Error(w, http.StatusConflict, "phone_exists", err.Error(), map[string]string{"phone": err.Error()})
			return
		}
		httpx.Error(w, http.StatusInternalServerError, "internal_error", "حدث خطأ غير متوقع.", nil)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"user": u})
}
