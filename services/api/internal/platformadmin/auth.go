// Package platformadmin is CoCo's own admin panel API (owner 2026-12-07), apart from every store:
// its own accounts (platform_admins, allowed by PLATFORM_ADMIN_EMAILS), its own sign-in cookie and
// its own token key, so no merchant token or cookie ever opens it.
package platformadmin

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/mail"
	"coco/services/api/internal/platform/egypt"
	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/platform/ratelimit"
)

const (
	cookieName  = "coco_platform"
	cookiePath  = "/api/v1/platform"
	sessionTTL  = 12 * time.Hour
	codeTTL     = 10 * time.Minute
	maxAttempts = 5
	minPassword = 12
	role        = "platform_admin"
)

// Auth signs platform admins in. A token is signed with a key derived from APP_SECRET that no
// merchant token uses.
type Auth struct {
	pool    *pgxpool.Pool
	rdb     *redis.Client
	limiter ratelimit.Limiter
	sender  MailSender
	key     string
	secret  string
	admins  []string
	assets  string
}

func NewAuth(pool *pgxpool.Pool, rdb *redis.Client, limiter ratelimit.Limiter, sender MailSender, appSecret string, admins []string, assets string) *Auth {
	return &Auth{pool: pool, rdb: rdb, limiter: limiter, sender: sender, key: appSecret + "|platform-admin-token",
		secret: appSecret, admins: admins, assets: strings.TrimRight(assets, "/")}
}

func (a *Auth) allowed(email string) bool { return email != "" && slices.Contains(a.admins, email) }

// allow counts a client against a limit; when Redis cannot count, the request is refused.
func (a *Auth) allow(r *http.Request, key string, limit int, window time.Duration) bool {
	ok, _, _, err := a.limiter.Allow(r.Context(), "platform:"+key, limit, window)
	return err == nil && ok
}

func cleanEmail(s string) string { return strings.ToLower(strings.TrimSpace(s)) }

type pendingCode struct {
	Hash     string `json:"hash"`
	Attempts int    `json:"attempts"`
	Claimed  bool   `json:"claimed,omitempty"`
}

func codeKey(email string) string { return "platform-code:" + email }

// checkCodeScript compares the code hash and counts a wrong guess atomically, deleting the
// pending code at the limit. A match claims the code for this caller alone, so the same code
// cannot set two passwords at once. It answers {matched, attempts, found, claimed}.
const checkCodeScript = `
local raw = redis.call('GET', KEYS[1])
if not raw then return {0, 0, 0, 0} end
local p = cjson.decode(raw)
if p.hash == ARGV[1] then
  if p.claimed then return {1, p.attempts or 0, 1, 0} end
  p.claimed = true
  redis.call('SET', KEYS[1], cjson.encode(p), 'KEEPTTL')
  return {1, p.attempts or 0, 1, 1}
end
p.attempts = (p.attempts or 0) + 1
if p.attempts >= tonumber(ARGV[2]) then
  redis.call('DEL', KEYS[1])
else
  redis.call('SET', KEYS[1], cjson.encode(p), 'KEEPTTL')
end
return {0, p.attempts, 1, 0}`

const releaseCodeScript = `
local raw = redis.call('GET', KEYS[1])
if not raw then return 0 end
local p = cjson.decode(raw)
if p.hash ~= ARGV[1] then return 0 end
p.claimed = false
redis.call('SET', KEYS[1], cjson.encode(p), 'KEEPTTL')
return 1`

const deleteCodeScript = `
local raw = redis.call('GET', KEYS[1])
if not raw then return 0 end
local p = cjson.decode(raw)
if p.hash ~= ARGV[1] then return 0 end
return redis.call('DEL', KEYS[1])`

func (a *Auth) codeHash(email, code string) string {
	m := hmac.New(sha256.New, []byte(a.secret))
	m.Write([]byte("platform|" + email + "|" + code))
	return hex.EncodeToString(m.Sum(nil))
}

// sendCode emails a code for setting the password. The answer is the same whether the email is an
// admin or not, so nobody learns who the admins are.
func (a *Auth) sendCode(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email string `json:"email"`
	}
	if err := httpx.DecodeJSON(r, &req, 4<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	email := cleanEmail(req.Email)
	if !a.allow(r, "code-ip:"+r.RemoteAddr, 10, time.Hour) || !a.allow(r, "code-email:"+email, 3, codeTTL) {
		httpx.Error(w, http.StatusTooManyRequests, "rate_limited", "طلبات كثيرة. حاول مرة أخرى بعد قليل.", nil)
		return
	}
	if a.allowed(email) {
		code, err := auth.NewCode()
		if err != nil {
			httpx.Internal(w)
			return
		}
		raw, _ := json.Marshal(pendingCode{Hash: a.codeHash(email, code)})
		if err := a.rdb.Set(r.Context(), codeKey(email), raw, codeTTL).Err(); err != nil {
			httpx.Internal(w)
			return
		}
		m, err := auth.PlatformCodeEmail(email, code, int(codeTTL.Minutes()), a.assets)
		if err == nil {
			err = a.sender.Send(r.Context(), m)
		}
		if err != nil {
			// The same answer as a non-admin email: a mail failure must not reveal the admins.
			// The code stays, in case the message did arrive.
			slog.Error("platform admin code mail", "err", err)
		}
	}
	httpx.JSON(w, http.StatusOK, map[string]string{"message": "إذا كان البريد مسجلًا لإدارة المنصة، يصل إليه كود خلال دقيقة."})
}

// setPassword takes the emailed code and the new password, then signs the admin in.
func (a *Auth) setPassword(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email    string `json:"email"`
		Code     string `json:"code"`
		Password string `json:"password"`
	}
	if err := httpx.DecodeJSON(r, &req, 4<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	email := cleanEmail(req.Email)
	if len(req.Password) < minPassword || len(req.Password) > 72 {
		msg := "كلمة المرور يجب أن تكون من 12 إلى 72 حرفًا."
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", msg, map[string]string{"password": msg})
		return
	}
	wrong := func() {
		msg := "الكود غير صحيح أو انتهت صلاحيته."
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", msg, map[string]string{"code": msg})
	}
	if !a.allow(r, "verify-ip:"+r.RemoteAddr, 20, time.Hour) {
		httpx.Error(w, http.StatusTooManyRequests, "rate_limited", "محاولات كثيرة. حاول مرة أخرى بعد قليل.", nil)
		return
	}
	if !a.allowed(email) {
		wrong()
		return
	}
	// Compare and count in one atomic step, so parallel guesses cannot share one count.
	res, err := a.rdb.Eval(r.Context(), checkCodeScript, []string{codeKey(email)},
		a.codeHash(email, egypt.NormalizePhone(req.Code)), maxAttempts).Result()
	if err != nil {
		httpx.Internal(w) // an uncounted wrong code would allow endless guesses
		return
	}
	vals, ok := res.([]any)
	if !ok || len(vals) != 4 {
		httpx.Internal(w)
		return
	}
	if matched, _ := vals[0].(int64); matched != 1 {
		wrong()
		return
	}
	if claimed, _ := vals[3].(int64); claimed != 1 {
		httpx.Error(w, http.StatusConflict, "code_in_use", "هذا الكود قيد الاستخدام الآن. انتظر لحظة.", nil)
		return
	}
	codeHash := a.codeHash(email, egypt.NormalizePhone(req.Code))
	release := func() {
		_ = a.rdb.Eval(context.WithoutCancel(r.Context()), releaseCodeScript, []string{codeKey(email)}, codeHash).Err()
	}
	hash, err := auth.HashSecret(req.Password)
	if err != nil {
		release()
		httpx.Internal(w)
		return
	}
	if _, err := a.pool.Exec(r.Context(), `INSERT INTO platform_admins (email, password_hash) VALUES ($1, $2)
		ON CONFLICT (email) DO UPDATE SET password_hash = $2, password_changed_at = NOW()`, email, hash); err != nil {
		release() // the code stays, so the same code can retry
		httpx.Internal(w)
		return
	}
	_ = a.rdb.Eval(r.Context(), deleteCodeScript, []string{codeKey(email)}, codeHash).Err()
	// Signed in a second later than the change, so the new session is not counted as older than it.
	a.signIn(w, r, email, time.Now().Add(time.Second))
}

// dummyHash makes a missing admin cost the same bcrypt work as a wrong password.
var dummyHash, _ = auth.HashSecret("coco platform timing")

// loginLimitKey counts wrong sign-ins per admin and address together, so knowing an admin's
// email is not enough to lock that admin out from everywhere.
func loginLimitKey(email, remoteAddr string) string {
	return "login-email-ip:" + email + "|" + remoteAddr
}

func (a *Auth) login(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if err := httpx.DecodeJSON(r, &req, 4<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	email := cleanEmail(req.Email)
	if !a.allow(r, "login-ip:"+r.RemoteAddr, 10, 15*time.Minute) || !a.allow(r, loginLimitKey(email, r.RemoteAddr), 10, 15*time.Minute) {
		httpx.Error(w, http.StatusTooManyRequests, "rate_limited", "محاولات كثيرة. حاول مرة أخرى بعد 15 دقيقة.", nil)
		return
	}
	var hash string
	err := a.pool.QueryRow(r.Context(), `SELECT password_hash FROM platform_admins WHERE email = $1`, email).Scan(&hash)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		httpx.Internal(w)
		return
	}
	if err != nil || !a.allowed(email) {
		auth.VerifySecret(dummyHash, req.Password)
		hash = ""
	}
	if hash == "" || !auth.VerifySecret(hash, req.Password) {
		httpx.Error(w, http.StatusUnauthorized, "invalid_credentials", "البريد الإلكتروني أو كلمة المرور غير صحيحة.", nil)
		return
	}
	a.signIn(w, r, email, time.Now())
}

func (a *Auth) signIn(w http.ResponseWriter, r *http.Request, email string, now time.Time) {
	token, err := auth.SignJWT(a.key, auth.Claims{UserID: email, TenantID: "platform", Role: role}, sessionTTL, now)
	if err != nil {
		httpx.Internal(w)
		return
	}
	http.SetCookie(w, &http.Cookie{Name: cookieName, Value: token, Path: cookiePath, MaxAge: int(sessionTTL.Seconds()),
		HttpOnly: true, Secure: secure(r), SameSite: http.SameSiteStrictMode})
	httpx.JSON(w, http.StatusOK, map[string]string{"email": email})
}

func (a *Auth) logout(w http.ResponseWriter, r *http.Request) {
	http.SetCookie(w, &http.Cookie{Name: cookieName, Value: "", Path: cookiePath, MaxAge: -1,
		HttpOnly: true, Secure: secure(r), SameSite: http.SameSiteStrictMode})
	w.WriteHeader(http.StatusNoContent)
}

func secure(r *http.Request) bool {
	return r.TLS != nil || r.Header.Get("X-Forwarded-Proto") == "https"
}

type emailKey struct{}

// require lets a request through only with a valid platform cookie of an admin still listed,
// signed in after the last password change.
func (a *Auth) require(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		c, err := r.Cookie(cookieName)
		if err != nil {
			httpx.Error(w, http.StatusUnauthorized, "unauthorized", "سجّل الدخول أولًا.", nil)
			return
		}
		// Store pages share the site with this panel, so the cookie alone never proves a write is ours.
		if r.Method != http.MethodGet && r.Method != http.MethodHead && r.Header.Get(auth.ClientHeader) == "" {
			httpx.Error(w, http.StatusForbidden, "forbidden", "طلب غير مسموح.", nil)
			return
		}
		claims, err := auth.VerifyJWT(a.key, c.Value, time.Now())
		if err != nil || claims.Role != role || claims.TenantID != "platform" || !a.allowed(claims.UserID) {
			httpx.Error(w, http.StatusUnauthorized, "unauthorized", "انتهت جلسة الدخول، سجّل الدخول مجددًا.", nil)
			return
		}
		var changed time.Time
		err = a.pool.QueryRow(r.Context(), `SELECT password_changed_at FROM platform_admins WHERE email = $1`, claims.UserID).Scan(&changed)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			httpx.Internal(w)
			return
		}
		if err != nil || claims.IssuedAt < changed.Unix() {
			httpx.Error(w, http.StatusUnauthorized, "unauthorized", "انتهت جلسة الدخول، سجّل الدخول مجددًا.", nil)
			return
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), emailKey{}, claims.UserID)))
	})
}

// MailSender delivers one email (mail.Sender): platform admins keep their email codes.
type MailSender interface {
	Send(ctx context.Context, m mail.Message) error
}

var _ MailSender = (*mail.Sender)(nil)
