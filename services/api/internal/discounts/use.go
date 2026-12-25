package discounts

import (
	"context"
	"errors"
	"fmt"
	"strconv"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/platform/money"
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

// CountUseInTx adds to a code's uses (or takes off, for an order that was not real); a store without
// the code changes nothing.
func CountUseInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, code string, by int) error {
	if code == "" {
		return nil
	}
	_, err := tx.Exec(ctx, `UPDATE discounts SET used = GREATEST(used + $3, 0) WHERE tenant_id = $1 AND code = $2`, tid, NormalizeCode(code), by)
	return err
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

// ActiveCoupon reads a code chosen for a message by its id: the code and its value as the customer
// reads it ("خصم 10%" or "خصم 50 ج.م"), or ok false when it cannot be used today (stopped, ended,
// used up, deleted), so the message goes without a code.
func ActiveCoupon(ctx context.Context, tx pgx.Tx, tid uuid.UUID, id, today string) (code, value string, ok bool, err error) {
	if id == "" {
		return "", "", false, nil
	}
	d, err := scan(tx.QueryRow(ctx, `SELECT `+columns+` FROM discounts WHERE tenant_id = $1 AND id = coco_uuid($2)`, tid, id))
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && StateOf(d, today) != "active") {
		return "", "", false, nil
	}
	if err != nil {
		return "", "", false, err
	}
	return d.Code, "خصم " + ValueText(d), true, nil
}

// ValueText is the discount as the customer reads it: "10%" or "50 ج.م".
func ValueText(d Discount) string {
	if d.Type == "percent" {
		return strconv.FormatFloat(d.Value.EGP(), 'f', -1, 64) + "%"
	}
	return d.Value.Format()
}
