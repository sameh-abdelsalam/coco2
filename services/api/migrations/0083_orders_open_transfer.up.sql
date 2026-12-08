-- Matching a transfer message to its order (orders/transfers.go, confirmation.go) reads only the
-- store's orders whose transfer is still open, not every order (load test 2026-12-09: 16 s at p95
-- on a store of 300,000 orders). The queries' own state lists are subsets of this one.
CREATE INDEX IF NOT EXISTS idx_orders_open_transfer ON orders (tenant_id, created_at)
    WHERE transfer->>'state' IN ('awaiting', 'checking', 'failed');
