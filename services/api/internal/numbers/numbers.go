// Package numbers gives every operation its number in one system (owner, 2026-11-26): two letters
// per kind, a dash and a running number per store, never "#". Orders keep their own count
// (OR-10401, orders.nextOrderNumber). Most records get theirs from the database when they are added
// (assign_number, migration 0021); CL and TR are given here, in op_counters, from 1001.
package numbers

import (
	"context"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// The kinds and their letters.
const (
	Remittance = "CL" // money handed over by a carrier or courier
	Transfer   = "TR" // a wallet transfer read by koko Pay
)

// Next returns the next number of a kind for the store, inside the caller's transaction (the
// counter row is locked until it commits, so two operations never get the same number).
func Next(ctx context.Context, tx pgx.Tx, tid uuid.UUID, kind string) (string, error) {
	var n int64
	err := tx.QueryRow(ctx, `INSERT INTO op_counters (tenant_id, kind, last) VALUES ($1, $2, 1001)
		ON CONFLICT (tenant_id, kind) DO UPDATE SET last = op_counters.last + 1 RETURNING last`, tid, kind).Scan(&n)
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%s-%d", kind, n), nil
}
