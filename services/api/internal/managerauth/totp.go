package managerauth

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/pquerna/otp"
	"github.com/pquerna/otp/totp"
)

// RFC 6238 settings every authenticator app understands: a 20-byte secret, 6 digits every
// 30 seconds (SHA-1), and one time step of drift either way.
const (
	Period     = 30
	Digits     = 6
	Skew       = 1
	SecretSize = 20
	Issuer     = "koko"
)

var codeOpts = totp.ValidateOpts{Period: Period, Digits: otp.DigitsSix, Algorithm: otp.AlgorithmSHA1}

// newKey makes a fresh random secret and its otpauth:// URI for the manager's app.
func newKey(account string) (secret, uri string, err error) {
	if strings.TrimSpace(account) == "" {
		account = "manager"
	}
	k, err := totp.Generate(totp.GenerateOpts{
		Issuer: Issuer, AccountName: account, Period: Period, SecretSize: SecretSize,
		Digits: otp.DigitsSix, Algorithm: otp.AlgorithmSHA1,
	})
	if err != nil {
		return "", "", err
	}
	return k.Secret(), k.URL(), nil
}

// normalizeCode keeps the digits a person typed ("123 456" -> "123456"); anything that is not
// exactly 6 digits returns "".
func normalizeCode(code string) string {
	code = strings.Map(func(r rune) rune {
		if r == ' ' || r == '-' {
			return -1
		}
		return r
	}, strings.TrimSpace(code))
	if len(code) != Digits {
		return ""
	}
	for _, r := range code {
		if r < '0' || r > '9' {
			return ""
		}
	}
	return code
}

// stepOf is the RFC 6238 time step counter of t.
func stepOf(t time.Time) int64 { return t.Unix() / Period }

// matchStep returns the time step whose code equals code, within one step of now.
func matchStep(secret, code string, now time.Time) (int64, bool) {
	code = normalizeCode(code)
	if code == "" {
		return 0, false
	}
	base := stepOf(now)
	for d := int64(-Skew); d <= Skew; d++ {
		step := base + d
		want, err := totp.GenerateCodeCustom(secret, time.Unix(step*Period, 0).UTC(), codeOpts)
		if err != nil {
			return 0, false
		}
		if subtle.ConstantTimeCompare([]byte(want), []byte(code)) == 1 {
			return step, true
		}
	}
	return 0, false
}

// sealer encrypts manager secrets at rest with a key derived from the application secret
// (AES-256-GCM). Each ciphertext is bound to its store and manager, so a row copied to another
// manager or store does not decrypt.
type sealer struct{ aead cipher.AEAD }

func newSealer(appSecret string) (*sealer, error) {
	if strings.TrimSpace(appSecret) == "" {
		return nil, errors.New("managerauth: application secret is empty")
	}
	key, err := hkdf.Key(sha256.New, []byte(appSecret), nil, "koko/managerauth/totp-secret/v1", 32)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	return &sealer{aead: aead}, nil
}

func boundTo(tid, userID uuid.UUID) []byte { return append(tid[:], userID[:]...) }

func (s *sealer) seal(tid, userID uuid.UUID, secret string) ([]byte, error) {
	nonce := make([]byte, s.aead.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return nil, err
	}
	return s.aead.Seal(nonce, nonce, []byte(secret), boundTo(tid, userID)), nil
}

func (s *sealer) open(tid, userID uuid.UUID, enc []byte) (string, error) {
	n := s.aead.NonceSize()
	if len(enc) < n {
		return "", errors.New("managerauth: stored secret is too short")
	}
	plain, err := s.aead.Open(nil, enc[:n], enc[n:], boundTo(tid, userID))
	if err != nil {
		return "", err
	}
	return string(plain), nil
}
