package domains

import "coco/services/api/internal/platform/seal"

// sealer encrypts certificates' private keys kept in the database (platform/seal).
type sealer struct{ s *seal.Sealer }

func newSealer(appSecret string) (*sealer, error) {
	s, err := seal.New(appSecret, "koko/domains/private-key/v1")
	return &sealer{s}, err
}

func (s *sealer) seal(label string, plain []byte) ([]byte, error) {
	return s.s.Seal([]byte(label), plain)
}

func (s *sealer) open(label string, enc []byte) ([]byte, error) {
	return s.s.Open([]byte(label), enc)
}
