package carriers

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
)

// A push older than the last recorded one never moves the status back; a poll (our clock) still applies.
func TestLatePushDoesNotMoveStatusBack(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	tid := uuid.New()
	if _, err := pool.Exec(ctx, `INSERT INTO tenants (id, slug, name) VALUES ($1, $2, 'متجر')`, tid, "late-"+tid.String()[:8]); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO carrier_shipments (tenant_id, order_id, carrier, tracking_number, status) VALUES ($1, $2, 'pushy', 'T1', 'created')`, tid, uuid.New()); err != nil {
		t.Fatal(err)
	}
	h := NewHandler(pool, NewRegistry(), nil)
	now := time.Now().UTC()
	status := func() string {
		var s string
		if err := pool.QueryRow(ctx, `SELECT status FROM carrier_shipments WHERE tenant_id = $1 AND tracking_number = 'T1'`, tid).Scan(&s); err != nil {
			t.Fatal(err)
		}
		return s
	}
	if err := h.recordEvent(ctx, tid, "pushy", "T1", Event{At: now, Status: Delivered}, nil, true); err != nil {
		t.Fatal(err)
	}
	if err := h.recordEvent(ctx, tid, "pushy", "T1", Event{At: now.Add(-time.Hour), Status: InTransit}, nil, true); err != nil {
		t.Fatal(err)
	}
	if s := status(); s != string(Delivered) {
		t.Fatalf("a late push moved the status back to %s", s)
	}
	if err := h.recordEvent(ctx, tid, "pushy", "T1", Event{At: now.Add(-time.Hour), Status: RTO}, nil, false); err != nil {
		t.Fatal(err)
	}
	if s := status(); s != string(RTO) {
		t.Fatalf("a poll must apply whatever the clock, got %s", s)
	}
}

// The COD receivable follows the order's due amount even when the company echoes no COD, and a
// label/cancel lookup only finds this store's own shipment in the named status.
func TestSaveShipmentKeepsExpectedCOD(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	tid, oid := uuid.New(), uuid.New()
	if _, err := pool.Exec(ctx, `INSERT INTO tenants (id, slug, name) VALUES ($1, $2, 'متجر')`, tid, "cod-"+tid.String()[:8]); err != nil {
		t.Fatal(err)
	}
	err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return saveShipment(ctx, tx, tid, "bosta", oid.String(), Shipment{TrackingNumber: "T9", Status: Created}, 75000)
	})
	if err != nil {
		t.Fatal(err)
	}
	var expected int64
	if err := pool.QueryRow(ctx, `SELECT expected_cod_piasters FROM cod_receivables WHERE tenant_id = $1`, tid).Scan(&expected); err != nil || expected != 75000 {
		t.Fatalf("expected COD = %d, %v", expected, err)
	}
	h := NewHandler(pool, NewRegistry(), nil)
	if !h.ownsShipment(ctx, tid, "bosta", "T9", string(Created)) || h.ownsShipment(ctx, tid, "bosta", "T9", string(Delivered)) || h.ownsShipment(ctx, uuid.New(), "bosta", "T9", "") {
		t.Fatal("ownsShipment must match tenant, carrier, tracking and status")
	}
}
