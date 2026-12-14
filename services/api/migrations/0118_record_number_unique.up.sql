-- One record number per store and kind, held by the database. The numbers
-- come from the assign_number trigger and op_counters (0020, 0021), which
-- hand each number out once, but nothing stopped a duplicate: a counter put
-- back by hand, a restored backup, or a row inserted with its number already
-- set (the trigger leaves a set number alone) would give two records of one
-- store the same number, and every search or link by that number would open
-- one of them by chance. Partial, because a payment integration keeps ''.
-- These indexes also serve the search by number, which read the whole store.
-- collections.remittance_number is left out: one remittance number is shared
-- by every collection of the batch on purpose.
CREATE UNIQUE INDEX IF NOT EXISTS uq_customers_number ON customers (tenant_id, number) WHERE number <> '';
CREATE UNIQUE INDEX IF NOT EXISTS uq_products_number ON products (tenant_id, number) WHERE number <> '';
CREATE UNIQUE INDEX IF NOT EXISTS uq_categories_number ON categories (tenant_id, number) WHERE number <> '';
CREATE UNIQUE INDEX IF NOT EXISTS uq_discounts_number ON discounts (tenant_id, number) WHERE number <> '';
CREATE UNIQUE INDEX IF NOT EXISTS uq_damaged_items_number ON damaged_items (tenant_id, number) WHERE number <> '';
CREATE UNIQUE INDEX IF NOT EXISTS uq_abandoned_carts_number ON abandoned_carts (tenant_id, number) WHERE number <> '';
CREATE UNIQUE INDEX IF NOT EXISTS uq_users_number ON users (tenant_id, number) WHERE number <> '';
CREATE UNIQUE INDEX IF NOT EXISTS uq_pay_devices_number ON pay_devices (tenant_id, number) WHERE number <> '';
CREATE UNIQUE INDEX IF NOT EXISTS uq_integrations_number ON integrations (tenant_id, number) WHERE number <> '';
CREATE UNIQUE INDEX IF NOT EXISTS uq_return_cases_number ON return_cases (tenant_id, number) WHERE number <> '';
CREATE UNIQUE INDEX IF NOT EXISTS uq_incoming_transfers_number ON incoming_transfers (tenant_id, number) WHERE number <> '';
