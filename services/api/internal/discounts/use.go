package discounts

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/platform/money"
)

// UseInTx checks a code against the products subtotal and counts one use, inside the caller's
// tenant transaction (so the order and the use are saved together, or neither is).
// It returns the discount amount, or the dashboard's message when the code cannot be used.
// The code is normalized as everywhere else, so a caller that passes it raw finds the same row.
func UseInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, code string, subtotal money.Piasters, today string) (money.Piasters, string, error) {
	code = NormalizeCode(code)
	d, err := scan(tx.QueryRow(ctx, `SELECT `+columns+` FROM discounts WHERE tenant_id = $1 AND code = $2 FOR UPDATE`, tid, code))
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, fmt.Sprintf("الكوبون %s غير موجود.", code), nil
	}
	if err != nil {
		return 0, "", err
	}
	if why := BlockedReason(d, subtotal, today); why != "" {
		return 0, why, nil
	}
	if _, err := tx.Exec(ctx, `UPDATE discounts SET used = used + 1 WHERE tenant_id = $1 AND id = $2`, tid, d.ID); err != nil {
		return 0, "", err
	}
	return Amount(d, subtotal), "", nil
}

// FindInTx reads a code inside the caller's transaction without counting a use (prices shown
// before an order is saved); ok is false when the store has no such code.
func FindInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, code string) (Discount, bool, error) {
	d, err := scan(tx.QueryRow(ctx, `SELECT `+columns+` FROM discounts WHERE tenant_id = $1 AND code = $2`, tid, NormalizeCode(code)))
	if errors.Is(err, pgx.ErrNoRows) {
		return Discount{}, false, nil
	}
	return d, err == nil, err
}
