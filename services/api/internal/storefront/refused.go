package storefront

import (
	"context"
	"log/slog"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/egypt"
	"coco/services/api/internal/platform/money"
)

// recordRefused keeps a refused checkout for the merchant, under the number that was refused. The customer's answer never waits on it
// being saved: a failure is only logged.
func (s *Service) recordRefused(ctx context.Context, tid uuid.UUID, phone string, in CheckoutInput, lines []Line, total money.Piasters, reason string) {
	if len(lines) == 0 || strings.TrimSpace(in.Name) == "" || !egypt.IsMobile(phone) {
		return // nobody to contact and nothing to sell
	}
	names := make([]string, 0, len(lines))
	for _, l := range lines {
		names = append(names, l.Product.Name)
	}
	if err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		return orders.AddRefused(ctx, tx, tid, orders.RefusedCheckout{CustomerName: in.Name, Phone: phone,
			Products: strings.Join(names, "، "), Value: total, Reason: reason})
	}); err != nil {
		slog.Error("storefront: refused checkout not recorded", "error", err)
	}
}

// refuseBusy records a checkout the address limit refused before it reached the cart.
func (s *Service) refuseBusy(ctx context.Context, tid, cartID uuid.UUID, in CheckoutInput) {
	var c cartRow
	if err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var err error
		c, err = loadCart(ctx, tx, tid, cartID, false)
		return err
	}); err != nil || c.OrderNumber != "" {
		return
	}
	if cart, lines, _, _, err := s.priceCart(ctx, tid, c); err == nil {
		s.recordRefused(ctx, tid, canonicalMobile(in.Phone), in, lines, cart.Totals.Total, orders.RefusedBusy)
	}
}
