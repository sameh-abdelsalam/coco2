// Package all lists every shipping company CoCo Orders can connect, in one place for the API and the
// worker. A company is added here once its adapter exists (shown for the owner's live trials).
package all

import (
	"coco/services/api/internal/carriers"
	"coco/services/api/internal/carriers/aramex"
	"coco/services/api/internal/carriers/bosta"
	"coco/services/api/internal/carriers/mylerz"
	"coco/services/api/internal/carriers/shipblu"
	"coco/services/api/internal/carriers/turbo"
)

func Registry() *carriers.Registry {
	return carriers.NewRegistry(bosta.New(), shipblu.New(), mylerz.New(), aramex.New(), turbo.New())
}
