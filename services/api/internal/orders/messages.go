package orders

import (
	"strings"

	"coco/services/api/internal/platform/money"
)

// Text pieces of the order messages (wamessages.go).

func shippingText(fee money.Piasters) string {
	if fee <= 0 {
		return "مجاني"
	}
	return fee.Format()
}

func addressText(o FullOrder) string {
	parts := []string{}
	for _, p := range []string{o.CustomerGovernorate, o.CustomerArea, o.CustomerAddress} {
		if p = strings.TrimSpace(p); p != "" {
			parts = append(parts, p)
		}
	}
	return strings.Join(parts, "، ")
}
