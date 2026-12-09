package webhooks

import (
	"github.com/google/uuid"

	"coco/services/api/internal/platform/seal"
)

// Sealer keeps endpoint secrets encrypted, each bound to its store and endpoint.
type Sealer struct{ s *seal.Sealer }

// NewSealer derives the webhook key from APP_SECRET.
func NewSealer(appSecret string) (*Sealer, error) {
	s, err := seal.New(appSecret, "koko/webhooks/secret/v1")
	return &Sealer{s}, err
}

func bound(tid, endpoint uuid.UUID) []byte { return append(tid[:], endpoint[:]...) }

func (s *Sealer) seal(tid, endpoint uuid.UUID, secret string) ([]byte, error) {
	return s.s.Seal(bound(tid, endpoint), []byte(secret))
}

func (s *Sealer) open(tid, endpoint uuid.UUID, enc []byte) (string, error) {
	plain, err := s.s.Open(bound(tid, endpoint), enc)
	return string(plain), err
}
