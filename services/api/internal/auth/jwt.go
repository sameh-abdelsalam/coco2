package auth

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"strings"
	"time"
)

var (
	ErrInvalidToken = errors.New("invalid or expired token")
	jwtHeaderB64    = base64.RawURLEncoding.EncodeToString([]byte(`{"alg":"HS256","typ":"JWT"}`))
)

// Claims holds the authenticated user and tenant identity.
type Claims struct {
	UserID   string `json:"sub"`
	TenantID string `json:"tid"`
	Role     string `json:"role"`
	Name     string `json:"name"`
	// DeviceID is set when the request came with a CoCo Pay device key instead of a sign-in token.
	DeviceID string `json:"-"`
	// Web marks a dashboard sign-in from a browser: only one may be open per account (owner 2026-12-11).
	Web      bool  `json:"web,omitempty"`
	IssuedAt int64 `json:"iat"`
	Expires  int64 `json:"exp"`
}

// SignJWT creates an HS256-signed JWT for the given claims.
func SignJWT(secret string, c Claims, ttl time.Duration, now time.Time) (string, error) {
	if c.UserID == "" || c.TenantID == "" || c.Role == "" {
		return "", errors.New("claims missing required fields")
	}
	c.IssuedAt = now.Unix()
	c.Expires = now.Add(ttl).Unix()
	payload, err := json.Marshal(c)
	if err != nil {
		return "", err
	}
	unsigned := jwtHeaderB64 + "." + base64.RawURLEncoding.EncodeToString(payload)
	sig := signHS256(secret, unsigned)
	return unsigned + "." + sig, nil
}

// VerifyJWT validates the signature and expiration of an HS256 JWT.
func VerifyJWT(secret, token string, now time.Time) (Claims, error) {
	parts := strings.Split(token, ".")
	if len(parts) != 3 || parts[0] != jwtHeaderB64 {
		return Claims{}, ErrInvalidToken
	}
	unsigned := parts[0] + "." + parts[1]
	expected := signHS256(secret, unsigned)
	if !hmac.Equal([]byte(parts[2]), []byte(expected)) {
		return Claims{}, ErrInvalidToken
	}
	raw, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return Claims{}, ErrInvalidToken
	}
	var c Claims
	if err := json.Unmarshal(raw, &c); err != nil {
		return Claims{}, ErrInvalidToken
	}
	if c.Expires <= now.Unix() {
		return Claims{}, ErrInvalidToken
	}
	return c, nil
}

func signHS256(secret, data string) string {
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write([]byte(data))
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}
