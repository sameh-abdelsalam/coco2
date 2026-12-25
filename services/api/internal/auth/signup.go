package auth

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math/big"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/redis/go-redis/v9"

	"coco/services/api/internal/platform/egypt"
	"coco/services/api/internal/platform/httpx"
)

// A new store is created only after its owner proves the mobile with a 6-digit code sent by WhatsApp
// from the platform number (owner 2026-12-08). POST /auth/signup/start checks the details and sends the code; POST /auth/signup/verify
// takes the code, creates the store and its owner, and signs them in. Nothing is saved in the
// database before the code is right; the pending sign-up waits in Redis for codeTTL.
const (
	codeTTL         = 10 * time.Minute
	codeMaxAttempts = 5
)

// PendingSignup is a sign-up waiting for its code. The password and the code are kept hashed.
type PendingSignup struct {
	StoreName    string `json:"storeName"`
	StoreSlug    string `json:"storeSlug"`
	Name         string `json:"name"`
	Phone        string `json:"phone"`
	Email        string `json:"email"`
	PasswordHash string `json:"passwordHash"`
	CodeHash     string `json:"codeHash"`
	Attempts     int    `json:"attempts"`
	Claimed      bool   `json:"claimed,omitempty"`
}

// SignupStore keeps pending sign-ups by mobile. Put with ttl 0 keeps the time already left.
type SignupStore interface {
	Put(ctx context.Context, key string, p PendingSignup, ttl time.Duration) error
	Get(ctx context.Context, key string) (PendingSignup, bool, error)
	Delete(ctx context.Context, key string) error
	// ClaimCode compares the code hash and counts a wrong guess in one atomic step, deleting
	// the pending entry at max wrong guesses. A match claims the entry for this caller alone:
	// a second use of the same code cannot run beside the first. ReleaseCode gives a claim
	// back after a passing failure; DeleteCode spends only the claimed entry, never a newer
	// code that replaced it meanwhile.
	ClaimCode(ctx context.Context, key, codeHash string, max int) (p PendingSignup, matched, claimed, found bool, attempts int, err error)
	ReleaseCode(ctx context.Context, key, codeHash string) error
	DeleteCode(ctx context.Context, key, codeHash string) error
}

// claimCodeScript is ClaimCode for Redis: compare, count, claim a match, and delete at the
// limit, atomically. It answers {matched, attempts, found, claimed, raw}.
const claimCodeScript = `
local raw = redis.call('GET', KEYS[1])
if not raw then return {0, 0, 0, 0, ''} end
local p = cjson.decode(raw)
if p.codeHash == ARGV[1] then
  if p.claimed then return {1, p.attempts or 0, 1, 0, raw} end
  p.claimed = true
  local claimedRaw = cjson.encode(p)
  redis.call('SET', KEYS[1], claimedRaw, 'KEEPTTL')
  return {1, p.attempts or 0, 1, 1, claimedRaw}
end
p.attempts = (p.attempts or 0) + 1
if p.attempts >= tonumber(ARGV[2]) then
  redis.call('DEL', KEYS[1])
else
  redis.call('SET', KEYS[1], cjson.encode(p), 'KEEPTTL')
end
return {0, p.attempts, 1, 0, ''}`

const releaseCodeScript = `
local raw = redis.call('GET', KEYS[1])
if not raw then return 0 end
local p = cjson.decode(raw)
if p.codeHash ~= ARGV[1] then return 0 end
p.claimed = false
redis.call('SET', KEYS[1], cjson.encode(p), 'KEEPTTL')
return 1`

const deleteCodeScript = `
local raw = redis.call('GET', KEYS[1])
if not raw then return 0 end
local p = cjson.decode(raw)
if p.codeHash ~= ARGV[1] then return 0 end
return redis.call('DEL', KEYS[1])`

// CodeSender delivers a 6-digit code to a mobile by WhatsApp (platformwa.Sender).
type CodeSender interface {
	SendCode(ctx context.Context, phone, code string) error
}

// RedisSignupStore keeps pending sign-ups in Redis.
type RedisSignupStore struct{ rdb *redis.Client }

func NewRedisSignupStore(rdb *redis.Client) *RedisSignupStore { return &RedisSignupStore{rdb: rdb} }

func signupKey(key string) string { return "signup:" + key }

func (s *RedisSignupStore) Put(ctx context.Context, key string, p PendingSignup, ttl time.Duration) error {
	raw, err := json.Marshal(p)
	if err != nil {
		return err
	}
	if ttl == 0 {
		return s.rdb.SetArgs(ctx, signupKey(key), raw, redis.SetArgs{KeepTTL: true, Mode: "XX"}).Err()
	}
	return s.rdb.Set(ctx, signupKey(key), raw, ttl).Err()
}

func (s *RedisSignupStore) Get(ctx context.Context, key string) (PendingSignup, bool, error) {
	raw, err := s.rdb.Get(ctx, signupKey(key)).Bytes()
	if errors.Is(err, redis.Nil) {
		return PendingSignup{}, false, nil
	}
	if err != nil {
		return PendingSignup{}, false, err
	}
	var p PendingSignup
	return p, true, json.Unmarshal(raw, &p)
}

func (s *RedisSignupStore) Delete(ctx context.Context, key string) error {
	return s.rdb.Del(ctx, signupKey(key)).Err()
}

func (s *RedisSignupStore) ClaimCode(ctx context.Context, key, codeHash string, max int) (PendingSignup, bool, bool, bool, int, error) {
	res, err := s.rdb.Eval(ctx, claimCodeScript, []string{signupKey(key)}, codeHash, max).Result()
	if err != nil {
		return PendingSignup{}, false, false, false, 0, err
	}
	vals, ok := res.([]any)
	if !ok || len(vals) != 5 {
		return PendingSignup{}, false, false, false, 0, errors.New("auth: bad code check answer")
	}
	matched, _ := vals[0].(int64)
	attempts, _ := vals[1].(int64)
	found, _ := vals[2].(int64)
	claimed, _ := vals[3].(int64)
	var p PendingSignup
	if raw, _ := vals[4].(string); raw != "" {
		if err := json.Unmarshal([]byte(raw), &p); err != nil {
			return PendingSignup{}, false, false, false, 0, err
		}
	}
	return p, matched == 1, claimed == 1, found == 1, int(attempts), nil
}

func (s *RedisSignupStore) ReleaseCode(ctx context.Context, key, codeHash string) error {
	return s.rdb.Eval(ctx, releaseCodeScript, []string{signupKey(key)}, codeHash).Err()
}

func (s *RedisSignupStore) DeleteCode(ctx context.Context, key, codeHash string) error {
	return s.rdb.Eval(ctx, deleteCodeScript, []string{signupKey(key)}, codeHash).Err()
}

// EnableSignup turns on sign-up and password reset by code: on WhatsApp through sender, or by
// email when mailer is set (until Meta approves the code template).
func (h *Handler) EnableSignup(store SignupStore, sender CodeSender, mailer MailSender) {
	h.signups, h.sender, h.mailer = store, sender, mailer
}

// codeHash ties a code to its key (the mobile) and the server's secret, so a leaked Redis copy reveals nothing.
func (h *Handler) codeHash(key, code string) string {
	m := hmac.New(sha256.New, []byte(h.secret))
	m.Write([]byte(key + "|" + code))
	return hex.EncodeToString(m.Sum(nil))
}

func newCode() (string, error) {
	n, err := rand.Int(rand.Reader, big.NewInt(1_000_000))
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%06d", n.Int64()), nil
}

// allow reports whether a client is under its limit; without a limiter everything is allowed.
// When Redis cannot count (it is down) the limit is counted in this server's memory instead
// (audit A11, owner 2026-11-30): guessing stays limited, and the owner with the right password
// still signs in.
func (h *Handler) allow(r *http.Request, key string, limit int, window time.Duration) bool {
	if h.limiter == nil {
		return true
	}
	ok, _, _, err := h.limiter.Allow(r.Context(), key, limit, window)
	if err != nil {
		slog.Error("rate limit in Redis unavailable, counting in memory", "key", strings.SplitN(key, ":", 2)[0], "error", err)
		return localLimit.allow(key, limit, window, time.Now())
	}
	return ok
}

// memoryLimit counts attempts in memory while Redis is down.
type memoryLimit struct {
	mu   sync.Mutex
	hits map[string]memoryHits
}

type memoryHits struct {
	count int
	until time.Time
}

var localLimit = &memoryLimit{hits: map[string]memoryHits{}}

func (m *memoryLimit) allow(key string, limit int, window time.Duration, now time.Time) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	if len(m.hits) > 10000 {
		for k, v := range m.hits {
			if now.After(v.until) {
				delete(m.hits, k)
			}
		}
	}
	h, known := m.hits[key]
	if !known && len(m.hits) >= 10000 {
		return false // full of live keys: refuse a new one rather than grow without bound
	}
	if now.After(h.until) {
		h = memoryHits{until: now.Add(window)}
	}
	h.count++
	m.hits[key] = h
	return h.count <= limit
}

func validateSignup(req *registerReq) map[string]string {
	req.StoreName = strings.TrimSpace(req.StoreName)
	req.StoreSlug = NormalizeSlug(req.StoreSlug)
	req.Name = strings.TrimSpace(req.Name)
	req.Phone = egypt.SignInPhone(req.Phone)
	req.Email = strings.ToLower(strings.TrimSpace(req.Email))
	fields := map[string]string{}
	if req.StoreName == "" || len([]rune(req.StoreName)) > 100 {
		fields["storeName"] = "اكتب اسم المتجر، 100 حرف على الأكثر."
	}
	if !slugRe.MatchString(req.StoreSlug) {
		fields["storeSlug"] = "رابط المتجر يجب أن يكون أحرفًا إنجليزية وأرقامًا وشرطات فقط."
	} else if reservedSlugs[req.StoreSlug] {
		fields["storeSlug"] = "هذا الرابط محجوز، اختر رابطًا آخر."
	}
	if req.Name == "" || len([]rune(req.Name)) > 100 {
		fields["name"] = "اكتب اسم المالك، 100 حرف على الأكثر."
	}
	if !egypt.IsMobile(req.Phone) {
		fields["phone"] = PhoneError
	}
	if !validEmail(req.Email) {
		fields["email"] = "اكتب بريدًا إلكترونيًا صحيحًا."
	}
	if len(req.Password) < 8 || len(req.Password) > 72 {
		fields["password"] = "كلمة المرور يجب أن تكون من 8 إلى 72 حرفًا."
	}
	return fields
}

// SignupStart checks the details, then sends a code by WhatsApp. Sending it again replaces the old code.
func (h *Handler) SignupStart(w http.ResponseWriter, r *http.Request) {
	if h.signups == nil {
		httpx.Error(w, http.StatusServiceUnavailable, "signup_off", "إنشاء الحسابات غير متاح الآن.", nil)
		return
	}
	var req registerReq
	if err := httpx.DecodeJSON(r, &req, 16<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	if fields := validateSignup(&req); len(fields) > 0 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", "يرجى مراجعة البيانات المدخلة.", fields)
		return
	}
	if !h.allow(r, "signup-ip:"+r.RemoteAddr, 10, time.Hour) || !h.allow(r, "signup-phone:"+req.Phone, 3, codeTTL) {
		httpx.Error(w, http.StatusTooManyRequests, "rate_limited", "طلبات كثيرة لإرسال الكود. انتظر قليلًا ثم حاول مرة أخرى.", nil)
		return
	}
	ctx := r.Context()
	if bs, ok := h.store.(banStore); ok {
		if banned, err := bs.Banned(ctx, req.Phone, req.Email, devicesOf(r)); err != nil {
			httpx.Internal(w)
			return
		} else if banned {
			httpx.Error(w, http.StatusForbidden, "signup_banned", BannedMsg, nil)
			return
		}
	}
	if _, err := h.store.FindUserByPhone(ctx, req.Phone); err == nil {
		httpx.Error(w, http.StatusConflict, "phone_exists", ErrPhoneExists.Error(), map[string]string{"phone": ErrPhoneExists.Error()})
		return
	} else if !errors.Is(err, ErrNotFound) {
		httpx.Internal(w) // a broken lookup must not send a code the signup cannot finish
		return
	}
	if taken, err := h.store.EmailTaken(ctx, req.Email); err != nil {
		httpx.Internal(w)
		return
	} else if taken {
		httpx.Error(w, http.StatusConflict, "email_exists", ErrEmailExists.Error(), map[string]string{"email": ErrEmailExists.Error()})
		return
	}
	if taken, err := h.store.SlugTaken(ctx, req.StoreSlug); err != nil {
		httpx.Internal(w)
		return
	} else if taken {
		httpx.Error(w, http.StatusConflict, "slug_exists", ErrSlugExists.Error(), map[string]string{"storeSlug": ErrSlugExists.Error()})
		return
	}

	hash, err := HashSecret(req.Password)
	code, cerr := newCode()
	if err != nil || cerr != nil {
		httpx.Internal(w)
		return
	}
	p := PendingSignup{StoreName: req.StoreName, StoreSlug: req.StoreSlug, Name: req.Name, Phone: req.Phone, Email: req.Email, PasswordHash: hash, CodeHash: h.codeHash(req.Phone, code)}
	if err := h.signups.Put(ctx, req.Phone, p, codeTTL); err != nil {
		httpx.Internal(w)
		return
	}
	if err := h.sendCode(ctx, purposeSignup, req.Phone, req.Email, code); err != nil {
		// The code itself is never logged.
		slog.Warn("signup code whatsapp failed", "error", err)
		_ = h.signups.Delete(ctx, req.Phone)
		httpx.Error(w, http.StatusBadGateway, "code_failed", "تعذّر إرسال الكود "+h.codeWhere()+". حاول مرة أخرى.", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"message": "تم إرسال كود التأكيد " + h.codeWhere() + ".", "expiresIn": int(codeTTL.Seconds())})
}

type verifyReq struct {
	Phone string `json:"phone"`
	Code  string `json:"code"`
}

// SignupVerify checks the code; when right it creates the store and its owner and signs them in.
func (h *Handler) SignupVerify(w http.ResponseWriter, r *http.Request) {
	if h.signups == nil {
		httpx.Error(w, http.StatusServiceUnavailable, "signup_off", "إنشاء الحسابات غير متاح الآن.", nil)
		return
	}
	var req verifyReq
	if err := httpx.DecodeJSON(r, &req, 4<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	phone := egypt.SignInPhone(req.Phone)
	code := egypt.NormalizePhone(req.Code)
	if !h.allow(r, "signup-verify-ip:"+r.RemoteAddr, 30, time.Hour) {
		httpx.Error(w, http.StatusTooManyRequests, "rate_limited", "محاولات كثيرة. انتظر قليلًا ثم حاول مرة أخرى.", nil)
		return
	}
	ctx := r.Context()
	codeHash := h.codeHash(phone, code)
	p, matched, claimed, found, attempts, err := h.signups.ClaimCode(ctx, phone, codeHash, codeMaxAttempts)
	if err != nil {
		httpx.Internal(w) // an uncounted wrong code would allow endless guesses
		return
	}
	if !found {
		httpx.Error(w, http.StatusGone, "code_expired", "انتهت صلاحية الكود. اطلب كودًا جديدًا.", map[string]string{"code": "انتهت صلاحية الكود. اطلب كودًا جديدًا."})
		return
	}
	if !matched {
		if attempts >= codeMaxAttempts {
			httpx.Error(w, http.StatusGone, "code_expired", "أخطأت في الكود أكثر من مرة. اطلب كودًا جديدًا.", map[string]string{"code": "أخطأت في الكود أكثر من مرة. اطلب كودًا جديدًا."})
			return
		}
		msg := fmt.Sprintf("الكود غير صحيح. المحاولات الباقية: %d.", codeMaxAttempts-attempts)
		httpx.Error(w, http.StatusUnprocessableEntity, "code_wrong", msg, map[string]string{"code": msg})
		return
	}
	if !claimed {
		httpx.Error(w, http.StatusConflict, "code_in_use", "هذا الكود قيد الاستخدام الآن. انتظر لحظة.", map[string]string{"code": "هذا الكود قيد الاستخدام الآن. انتظر لحظة."})
		return
	}
	release := func() { _ = h.signups.ReleaseCode(context.WithoutCancel(ctx), phone, codeHash) }
	// Banned since the code was sent (the store was blocked in between): no new store.
	if bs, ok := h.store.(banStore); ok {
		if banned, err := bs.Banned(ctx, p.Phone, p.Email, devicesOf(r)); err != nil {
			release()
			httpx.Internal(w)
			return
		} else if banned {
			_ = h.signups.DeleteCode(ctx, phone, codeHash)
			httpx.Error(w, http.StatusForbidden, "signup_banned", BannedMsg, nil)
			return
		}
	}
	u, err := h.store.RegisterTenantAndOwner(ctx, p.StoreName, p.StoreSlug, p.Name, p.Phone, p.Email, p.PasswordHash)
	// A passing failure (database hiccup) keeps the code, so the same code can finish the
	// sign-up; success and a real conflict spend it.
	if err == nil || errors.Is(err, ErrPhoneExists) || errors.Is(err, ErrEmailExists) || errors.Is(err, ErrSlugExists) {
		_ = h.signups.DeleteCode(ctx, phone, codeHash)
	} else {
		release()
	}

	switch {
	case errors.Is(err, ErrPhoneExists):
		httpx.Error(w, http.StatusConflict, "phone_exists", err.Error(), map[string]string{"phone": err.Error()})
		return
	case errors.Is(err, ErrEmailExists):
		httpx.Error(w, http.StatusConflict, "email_exists", err.Error(), map[string]string{"email": err.Error()})
		return
	case errors.Is(err, ErrSlugExists):
		httpx.Error(w, http.StatusConflict, "slug_exists", err.Error(), map[string]string{"storeSlug": err.Error()})
		return
	case err != nil:
		httpx.Internal(w)
		return
	}
	if h.onNewStore != nil {
		h.onNewStore(p.StoreName, p.StoreSlug, p.Name, p.Phone)
	}
	now := time.Now()
	if err := h.signedIn(w, r, u.TenantID, u.ID, now); err != nil {
		httpx.Internal(w)
		return
	}
	token, err := SignJWT(h.secret, Claims{UserID: u.ID.String(), TenantID: u.TenantID.String(), Role: u.Role, Name: u.Name, Web: len(devicesOf(r)) > 0}, h.jwtTTL, now)
	if err != nil {
		httpx.Internal(w)
		return
	}
	setSession(w, r, token, h.jwtTTL)
	httpx.JSON(w, http.StatusCreated, map[string]any{"token": token, "user": u})
}

// NewCode returns a random 6-digit code (also used by the platform admin panel).
func NewCode() (string, error) { return newCode() }
