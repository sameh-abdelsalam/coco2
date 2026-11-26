package auth

import (
	"errors"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"

	"koko/services/api/internal/platform/httpx"
	"koko/services/api/internal/platform/ratelimit"
)

var slugRe = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$`)

// Handler serves authentication, tenant registration, employees, and owner PIN endpoints.
type Handler struct {
	store   Store
	pinGate *PINGate
	limiter ratelimit.Limiter
	secret  string
	jwtTTL  time.Duration
}

func NewHandler(store Store, pinGate *PINGate, limiter ratelimit.Limiter, secret string, jwtTTL time.Duration) *Handler {
	return &Handler{
		store:   store,
		pinGate: pinGate,
		limiter: limiter,
		secret:  secret,
		jwtTTL:  jwtTTL,
	}
}

type registerReq struct {
	StoreName string `json:"storeName"`
	StoreSlug string `json:"storeSlug"`
	Name      string `json:"name"`
	Email     string `json:"email"`
	Password  string `json:"password"`
}

func (h *Handler) Register(w http.ResponseWriter, r *http.Request) {
	var req registerReq
	if err := httpx.DecodeJSON(r, &req, 64<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	req.StoreName = strings.TrimSpace(req.StoreName)
	req.StoreSlug = NormalizeSlug(req.StoreSlug)
	req.Name = strings.TrimSpace(req.Name)
	req.Email = strings.ToLower(strings.TrimSpace(req.Email))

	fields := map[string]string{}
	if req.StoreName == "" {
		fields["storeName"] = "اكتب اسم المتجر."
	}
	if !slugRe.MatchString(req.StoreSlug) {
		fields["storeSlug"] = "رابط المتجر يجب أن يكون أحرفًا إنجليزية وأرقامًا وشرطات فقط."
	}
	if req.Name == "" {
		fields["name"] = "اكتب اسم المالك."
	}
	if !strings.Contains(req.Email, "@") {
		fields["email"] = "اكتب بريدًا إلكترونيًا صحيحًا."
	}
	if len(req.Password) < 8 {
		fields["password"] = "كلمة المرور يجب أن تكون 8 أحرف على الأقل."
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

	u, err := h.store.RegisterTenantAndOwner(r.Context(), req.StoreName, req.StoreSlug, req.Name, req.Email, hash)
	if err != nil {
		switch {
		case errors.Is(err, ErrEmailExists):
			httpx.Error(w, http.StatusConflict, "email_exists", err.Error(), map[string]string{"email": err.Error()})
		case errors.Is(err, ErrSlugExists):
			httpx.Error(w, http.StatusConflict, "slug_exists", err.Error(), map[string]string{"storeSlug": err.Error()})
		default:
			httpx.Error(w, http.StatusInternalServerError, "internal_error", "حدث خطأ غير متوقع.", nil)
		}
		return
	}

	token, err := SignJWT(h.secret, Claims{
		UserID:   u.ID.String(),
		TenantID: u.TenantID.String(),
		Role:     u.Role,
		Name:     u.Name,
	}, h.jwtTTL, time.Now())
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal_error", "حدث خطأ غير متوقع.", nil)
		return
	}

	httpx.JSON(w, http.StatusCreated, map[string]any{
		"token": token,
		"user":  u,
	})
}

type loginReq struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

func (h *Handler) Login(w http.ResponseWriter, r *http.Request) {
	if h.limiter != nil {
		allowed, _, _, err := h.limiter.Allow(r.Context(), "login:"+r.RemoteAddr, 20, time.Minute)
		if err == nil && !allowed {
			httpx.Error(w, http.StatusTooManyRequests, "rate_limited", "محاولات تسجيل دخول كثيرة. انتظر دقيقة ثم حاول مجددًا.", nil)
			return
		}
	}

	var req loginReq
	if err := httpx.DecodeJSON(r, &req, 32<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	req.Email = strings.ToLower(strings.TrimSpace(req.Email))

	u, err := h.store.FindUserByEmail(r.Context(), req.Email)
	if err != nil || !u.Active || !VerifySecret(u.PasswordHash, req.Password) {
		httpx.Error(w, http.StatusUnauthorized, "invalid_credentials", "البريد الإلكتروني أو كلمة المرور غير صحيحة.", nil)
		return
	}

	token, err := SignJWT(h.secret, Claims{
		UserID:   u.ID.String(),
		TenantID: u.TenantID.String(),
		Role:     u.Role,
		Name:     u.Name,
	}, h.jwtTTL, time.Now())
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal_error", "حدث خطأ غير متوقع.", nil)
		return
	}

	httpx.JSON(w, http.StatusOK, map[string]any{
		"token": token,
		"user":  u,
	})
}

func (h *Handler) Logout(w http.ResponseWriter, _ *http.Request) {
	w.WriteHeader(http.StatusNoContent)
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
	if err != nil {
		httpx.Error(w, http.StatusUnauthorized, "unauthorized", "الحساب غير موجود.", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"user": u})
}

type createEmployeeReq struct {
	Name     string `json:"name"`
	Email    string `json:"email"`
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
	req.Email = strings.ToLower(strings.TrimSpace(req.Email))

	fields := map[string]string{}
	if req.Name == "" {
		fields["name"] = "اكتب اسم الموظف."
	}
	if !strings.Contains(req.Email, "@") {
		fields["email"] = "اكتب بريدًا إلكترونيًا صحيحًا."
	}
	if len(req.Password) < 8 {
		fields["password"] = "كلمة المرور يجب أن تكون 8 أحرف على الأقل."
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
	u, err := h.store.CreateEmployee(r.Context(), tid, req.Name, req.Email, hash)
	if err != nil {
		if errors.Is(err, ErrEmailExists) {
			httpx.Error(w, http.StatusConflict, "email_exists", err.Error(), map[string]string{"email": err.Error()})
			return
		}
		httpx.Error(w, http.StatusInternalServerError, "internal_error", "حدث خطأ غير متوقع.", nil)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"user": u})
}

type pinReq struct {
	PIN string `json:"pin"`
}

func (h *Handler) SetOwnerPIN(w http.ResponseWriter, r *http.Request) {
	c, _ := ClaimsFromContext(r.Context())
	tid, _ := uuid.Parse(c.TenantID)
	var req pinReq
	if err := httpx.DecodeJSON(r, &req, 8<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	if !ValidatePIN(req.PIN) {
		httpx.Error(w, http.StatusUnprocessableEntity, "invalid_pin", "الرقم السري يجب أن يكون من 4 إلى 6 أرقام.", map[string]string{"pin": "الرقم السري يجب أن يكون من 4 إلى 6 أرقام."})
		return
	}
	hash, err := HashSecret(req.PIN)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal_error", "حدث خطأ غير متوقع.", nil)
		return
	}
	if err := h.store.SetOwnerPinHash(r.Context(), tid, hash); err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal_error", "حدث خطأ غير متوقع.", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (h *Handler) VerifyOwnerPIN(w http.ResponseWriter, r *http.Request) {
	var req pinReq
	if err := httpx.DecodeJSON(r, &req, 8<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	c, _ := ClaimsFromContext(r.Context())
	if err := h.verifyPIN(r, c, req.PIN); err != nil {
		WritePINError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"verified": true})
}

func (h *Handler) verifyPIN(r *http.Request, c Claims, pin string) error {
	tid, _ := uuid.Parse(c.TenantID)
	hash, err := h.store.GetOwnerPinHash(r.Context(), tid)
	if err != nil {
		return err
	}
	return h.pinGate.Verify(r.Context(), c.TenantID, c.UserID, hash, pin)
}

// CheckOwnerPIN guards steps that need the owner's approval (refund, reopen, delete): the owner
// passes; an employee must give the owner's PIN, with the same lock after wrong tries.
func (h *Handler) CheckOwnerPIN(r *http.Request, pin string) error {
	c, _ := ClaimsFromContext(r.Context())
	if c.Role == "owner" {
		return nil
	}
	if pin == "" {
		return ErrPINRequired
	}
	return h.verifyPIN(r, c, pin)
}

// WritePINError answers a failed PIN check with the right status and message.
func WritePINError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, ErrPINRequired):
		httpx.Error(w, http.StatusForbidden, "pin_required", err.Error(), map[string]string{"pin": err.Error()})
	case errors.Is(err, ErrPINNotSet):
		httpx.Error(w, http.StatusConflict, "pin_not_set", err.Error(), nil)
	case errors.Is(err, ErrPINLocked):
		httpx.Error(w, http.StatusTooManyRequests, "pin_locked", err.Error(), nil)
	case errors.Is(err, ErrPINWrong):
		httpx.Error(w, http.StatusUnauthorized, "pin_wrong", err.Error(), map[string]string{"pin": err.Error()})
	default:
		httpx.Error(w, http.StatusInternalServerError, "internal_error", "حدث خطأ غير متوقع.", nil)
	}
}
