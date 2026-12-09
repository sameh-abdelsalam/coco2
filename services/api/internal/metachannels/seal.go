// Package metachannels connects a store's WhatsApp numbers, Facebook pages and Instagram accounts
// (Meta app CoCo Orders) and keeps their conversations for the unified inbox (docs/15).
package metachannels

import (
	"github.com/google/uuid"

	"coco/services/api/internal/platform/seal"
)

// sealer encrypts a channel's access token at rest (platform/seal), bound to its store and channel
// id, so a copied row does not open.
type sealer struct{ s *seal.Sealer }

func newSealer(appSecret string) (*sealer, error) {
	s, err := seal.New(appSecret, "koko/metachannels/token/v1")
	return &sealer{s}, err
}

func bound(tid uuid.UUID, externalID string) []byte { return append(tid[:], externalID...) }

func (s *sealer) seal(tid uuid.UUID, externalID, token string) ([]byte, error) {
	return s.s.Seal(bound(tid, externalID), []byte(token))
}

func (s *sealer) open(tid uuid.UUID, externalID string, enc []byte) (string, error) {
	plain, err := s.s.Open(bound(tid, externalID), enc)
	return string(plain), err
}
