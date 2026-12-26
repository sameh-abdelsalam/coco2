-- The wave check of a store in a rush (orders/flood.go) reads its last orders and counts those of ten
-- minutes: only the carts that became orders, newest first (crowd test 2026-12-26).
CREATE INDEX IF NOT EXISTS idx_storefront_carts_ordered ON storefront_carts (tenant_id, updated_at DESC)
    WHERE order_id IS NOT NULL;
