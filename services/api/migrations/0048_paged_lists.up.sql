-- Indexes for the lists read page by page on the server (plan PLAN_server_calculations_2026-11-30,
-- phase 4): each list is ordered newest first within a store.
CREATE INDEX IF NOT EXISTS idx_return_cases_list ON return_cases (tenant_id, created_at DESC, id);
CREATE INDEX IF NOT EXISTS idx_collections_list ON collections (tenant_id, created_at DESC, id);
CREATE INDEX IF NOT EXISTS idx_damaged_items_list ON damaged_items (tenant_id, created_at DESC, id);
