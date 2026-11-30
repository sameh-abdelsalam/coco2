// Package all lists every shipping company koko can connect, in one place for the API and the
// worker. A company is added here once its adapter exists (shown for the owner's live trials).
package all

import (
	"koko/services/api/internal/carriers"
	"koko/services/api/internal/carriers/aramex"
	"koko/services/api/internal/carriers/bosta"
	"koko/services/api/internal/carriers/mylerz"
	"koko/services/api/internal/carriers/shipblu"
	"koko/services/api/internal/carriers/turbo"
)

func Registry() *carriers.Registry {
	return carriers.NewRegistry(bosta.New(), shipblu.New(), mylerz.New(), aramex.New(), turbo.New())
}
