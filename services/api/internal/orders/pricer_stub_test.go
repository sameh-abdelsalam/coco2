package orders

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// keepPricer is a Pricer for engine tests whose products are not in a catalog: it keeps the lines
// and amounts as sent. The real pricer is tested in internal/pricing.
type keepPricer struct{}

func (keepPricer) ApplyInTx(context.Context, pgx.Tx, uuid.UUID, *CreateRequest) (FieldErrors, error) {
	return FieldErrors{}, nil
}

func (keepPricer) ItemPricesInTx(_ context.Context, _ pgx.Tx, _ uuid.UUID, items, _ []OrderItem) ([]OrderItem, FieldErrors, error) {
	return items, FieldErrors{}, nil
}
