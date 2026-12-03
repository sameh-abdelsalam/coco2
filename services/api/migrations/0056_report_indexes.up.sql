-- Reports and the returns page on a big store (load test 2026-12-03, quality P01): the columns the
-- sums read sit in the index itself, so PostgreSQL answers from the index without reading the table.

-- Report days and carriers over a period (reports/overview.go).
-- It also serves the newest-first lists, so the plain (tenant_id, created_at) index is dropped.
DROP INDEX IF EXISTS idx_orders_tenant_created;
CREATE INDEX IF NOT EXISTS idx_orders_report
    ON orders(tenant_id, created_at) INCLUDE (delivery_status, total_piasters, carrier, carrier_label);

-- The returns page counters and money sums over all of a store's cases (returns/list.go).
CREATE INDEX IF NOT EXISTS idx_return_cases_summary
    ON return_cases(tenant_id, status, money_status)
    INCLUDE (shipping_cost_piasters, customer_share_piasters, paid_by_customer_piasters, surcharge_piasters);
