// Package seal encrypts secrets kept in the database (AES-256-GCM, key derived from APP_SECRET per
// purpose), so a copy of the database alone opens nothing. The stored form is nonce || ciphertext.
package seal

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"strings"
)

// Sealer seals for one purpose; the purpose string is part of the key, so never change it.
type Sealer struct{ aead cipher.AEAD }

// New derives the key for purpose (for example "koko/carriers/credentials/v1") from appSecret.
func New(appSecret, purpose string) (*Sealer, error) {
	if strings.TrimSpace(appSecret) == "" {
		return nil, errors.New("seal: application secret is empty")
	}
	if strings.TrimSpace(purpose) == "" {
		return nil, errors.New("seal: purpose is empty")
	}
	key, err := hkdf.Key(sha256.New, []byte(appSecret), nil, purpose, 32)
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
	return &Sealer{aead: aead}, nil
}

// Seal encrypts plain bound to bind (a row copied under another bind does not open).
func (s *Sealer) Seal(bind, plain []byte) ([]byte, error) {
	nonce := make([]byte, s.aead.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return nil, err
	}
	return s.aead.Seal(nonce, nonce, plain, bind), nil
}

// Open decrypts what Seal wrote with the same bind.
func (s *Sealer) Open(bind, enc []byte) ([]byte, error) {
	n := s.aead.NonceSize()
	if len(enc) < n {
		return nil, errors.New("seal: sealed value is too short")
	}
	return s.aead.Open(nil, enc[:n], enc[n:], bind)
}
