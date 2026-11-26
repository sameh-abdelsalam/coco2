-- Short payment links (owner, 2026-11-26): kokoorders.online/pay/7KQ2M9XD instead of a long token.
-- This table only says which store a code belongs to, so the page can open that store's data under
-- its row security; it holds nothing else and has no row security of its own. Codes are 8
-- characters from 31 that cannot be confused (no 0/O, 1/I/L), drawn at random.
CREATE TABLE IF NOT EXISTS pay_codes (
    code TEXT PRIMARY KEY,
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
