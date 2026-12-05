// Package metachannels connects a store's WhatsApp numbers, Facebook pages and Instagram accounts
// (Meta app CoCo Orders) and keeps their conversations for the unified inbox (docs/17).
package metachannels

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"strings"

	"github.com/google/uuid"
)

// sealer encrypts a channel's access token at rest (AES-256-GCM, key derived from the application
// secret). Each ciphertext is bound to its store and channel id, so a copied row does not open.
type sealer struct{ aead cipher.AEAD }

func newSealer(appSecret string) (*sealer, error) {
	if strings.TrimSpace(appSecret) == "" {
		return nil, errors.New("metachannels: application secret is empty")
	}
	key, err := hkdf.Key(sha256.New, []byte(appSecret), nil, "koko/metachannels/token/v1", 32)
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

func bound(tid uuid.UUID, externalID string) []byte { return append(tid[:], externalID...) }

func (s *sealer) seal(tid uuid.UUID, externalID, token string) ([]byte, error) {
	nonce := make([]byte, s.aead.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return nil, err
	}
	return s.aead.Seal(nonce, nonce, []byte(token), bound(tid, externalID)), nil
}

func (s *sealer) open(tid uuid.UUID, externalID string, enc []byte) (string, error) {
	n := s.aead.NonceSize()
	if len(enc) < n {
		return "", errors.New("metachannels: stored token is too short")
	}
	plain, err := s.aead.Open(nil, enc[:n], enc[n:], bound(tid, externalID))
	return string(plain), err
}
