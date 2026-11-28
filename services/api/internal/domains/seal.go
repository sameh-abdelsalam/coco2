package domains

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"strings"
)

// sealer encrypts private keys kept in the database with a key made from APP_SECRET, so a copy of
// the database alone does not give the certificates' keys.
type sealer struct{ aead cipher.AEAD }

func newSealer(appSecret string) (*sealer, error) {
	if strings.TrimSpace(appSecret) == "" {
		return nil, errors.New("domains: application secret is empty")
	}
	key, err := hkdf.Key(sha256.New, []byte(appSecret), nil, "koko/domains/private-key/v1", 32)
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

func (s *sealer) seal(label string, plain []byte) ([]byte, error) {
	nonce := make([]byte, s.aead.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return nil, err
	}
	return s.aead.Seal(nonce, nonce, plain, []byte(label)), nil
}

func (s *sealer) open(label string, enc []byte) ([]byte, error) {
	n := s.aead.NonceSize()
	if len(enc) < n {
		return nil, errors.New("domains: sealed key is too short")
	}
	return s.aead.Open(nil, enc[:n], enc[n:], []byte(label))
}
