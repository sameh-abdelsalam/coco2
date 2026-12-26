package orders

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
)

// Pricer prices an order typed in the dashboard from the store's own data (catalog prices,
// installed shipping and payment apps, discount codes, the deposit rule and amounts carried from
// earlier returns), so no amount is taken from the browser (plan PLAN_server_calculations, phase 1).
// internal/pricing implements it; main plugs it in with SetPricer.
type Pricer interface {
	// ApplyInTx replaces every amount of the request with the server's: item prices, shipping fee,
	// amount carried from returns, total, plan, deposit, payment and carrier names.
	ApplyInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, req *CreateRequest) (FieldErrors, error)
	// ItemPricesInTx gives each line its catalog price; a line equal to one in kept keeps the price
	// it was saved with (editing an order never reprices what was already agreed).
	ItemPricesInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, items, kept []OrderItem) ([]OrderItem, FieldErrors, error)
}

// ErrNoPricer is returned when the API was started without a pricer (a wiring mistake).
var ErrNoPricer = errors.New("orders: no pricer set")

// SetPricer plugs in the dashboard order pricer (internal/pricing).
func (s *Store) SetPricer(p Pricer) { s.pricer = p }

// CreateFromDashboard saves an order typed in the dashboard: the server prices it first, in the
// same transaction, then saves it like any other order.
func (s *Store) CreateFromDashboard(ctx context.Context, tid uuid.UUID, req CreateRequest, actor string) (OrderView, error) {
	if s.pricer == nil {
		return OrderView{}, ErrNoPricer
	}
	var v OrderView
	err := db.WithTenantTxAgain(ctx, s.pool, tid, func(tx pgx.Tx) error {
		req := req // priced again from what was typed if it runs again
		req.Channel = ""
		errs, err := s.pricer.ApplyInTx(ctx, tx, tid, &req)
		if err != nil {
			return err
		}
		for k, msg := range req.Validate() {
			if errs[k] == "" {
				errs[k] = msg
			}
		}
		if len(errs) > 0 {
			return &ValidationError{Fields: errs}
		}
		v, err = s.CreateInTx(ctx, tx, tid, req, actor)
		return err
	})
	return v, err
}
