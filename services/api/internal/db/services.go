package db

import (
	"context"
	"net/http"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/platform/httpx"
)

// The services the platform panel can turn off for one store (owner 2026-12-11).
const (
	ServiceWhatsApp = "whatsapp"
	ServicePayments = "payments" // online payment for customers; cash on delivery always stays
	ServiceAI       = "ai"
	ServiceShipping = "shipping"
)

// ServiceOffMsg is what the store's team sees when a stopped service is used.
const ServiceOffMsg = "هذه الخدمة موقوفة لهذا المتجر من إدارة المنصة. للاستفسار تواصل مع دعم CoCo Orders."

type rowQuerier interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// ServiceOff says whether the platform turned a service off for a store. A failed read counts as
// on: a database hiccup must never stop a merchant's service.
func ServiceOff(ctx context.Context, q rowQuerier, tid uuid.UUID, service string) bool {
	var off bool
	if err := q.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM store_services_off WHERE tenant_id = $1 AND service = $2)`, tid, service).Scan(&off); err != nil {
		return false
	}
	return off
}

// ServiceGuard answers 403 service_off on the routes of a service the platform turned off.
func ServiceGuard(pool *pgxpool.Pool, service string, tid func(*http.Request) uuid.UUID) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if id := tid(r); id != uuid.Nil && ServiceOff(r.Context(), pool, id, service) {
				httpx.Error(w, http.StatusForbidden, "service_off", ServiceOffMsg, nil)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}
