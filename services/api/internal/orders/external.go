package orders

import (
	"context"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/platform/money"
)

// Steps other modules run on an order inside their own transaction (collections, returns), so the
// order's ledger, derived fields and activity log stay in step with their records.

// RecordRemittance writes the carrier's remittance for one order (called by the collections page
// for each order of a remittance), same as recordRemittance in engine.ts.
func (s *Store) RecordRemittance(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID string, amount, fee money.Piasters, reference string, actor Actor) error {
	st, err := s.beginStep(ctx, tx, tid, orderID, actor)
	if err != nil {
		return err
	}
	st.addMoney(MoneyEntry{Kind: "remittance", Amount: amount, Fee: fee, Reference: reference, By: actor.Name})
	st.log("money", fmt.Sprintf("ورّدت %s %s بعد خصم رسوم %s", st.order.CarrierLabel, (amount-fee).Format(), fee.Format()))
	_, err = s.finishStep(st)
	return err
}

// SetCarrierBilling plugs in shipping prices and carrier accounts (phase O5).
func (s *Store) SetCarrierBilling(b CarrierBilling) { s.billing = b }

// SetReturnCases plugs in the open return cases the refund rules read (phase O6).
func (s *Store) SetReturnCases(f func(ctx context.Context, tx pgx.Tx, tid uuid.UUID) ([]ReturnCaseMoney, error)) {
	s.returnCases = f
}
