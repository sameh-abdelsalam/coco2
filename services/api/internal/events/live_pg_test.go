package events_test

import (
	"context"
	"errors"
	"log/slog"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/testdb"
)

// A committed order reaches the store's connected dashboard; a rolled-back change sends nothing.
func TestOrderEventsReachTheDashboard(t *testing.T) {
	pool := testdb.Open(t)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر", "ev-"+suffix, "المالك", "", "ev-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	hub := events.NewHub()
	go hub.Listen(ctx, pool, slog.Default())

	streamCtx, stopStream := context.WithCancel(ctx)
	rec := httptest.NewRecorder()
	done := make(chan struct{})
	go func() {
		hub.ServeSSE(u.TenantID.String(), rec, httptest.NewRequest("GET", "/api/v1/events", nil).WithContext(streamCtx))
		close(done)
	}()
	time.Sleep(300 * time.Millisecond) // listener and stream ready

	// Rolled back: never announced.
	rollback := errors.New("rollback")
	_ = db.WithTenantTx(ctx, pool, u.TenantID, func(tx pgx.Tx) error {
		_ = events.Notify(ctx, tx, u.TenantID, "order.updated", map[string]string{"orderNumber": "#ROLLED-BACK"})
		return rollback
	})
	o, err := orders.NewStore(pool).Create(ctx, u.TenantID, orders.CreateRequest{
		CustomerName: "عميل", CustomerPhone: "01012345678", CustomerGovernorate: "القاهرة", CustomerAddress: "الدقي",
		Items: []orders.OrderItem{{Name: "قلم", Quantity: 1, UnitPrice: 1000}}, Total: 1000, Carrier: "bosta", PaymentPlan: "cod",
	}, "المالك")
	if err != nil {
		t.Fatal(err)
	}
	time.Sleep(500 * time.Millisecond)
	stopStream()
	<-done

	body := rec.Body.String()
	if !strings.Contains(body, `"event":"order.created"`) || !strings.Contains(body, o.OrderNumber) {
		t.Fatalf("created order not streamed: %s", body)
	}
	if strings.Contains(body, "#ROLLED-BACK") {
		t.Fatal("a rolled-back change must not be streamed")
	}
}
