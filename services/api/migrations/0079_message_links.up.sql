-- Message links (plan PLAN_wa_messages, owner 2026-12-08): every WhatsApp template button opens
-- https://<base>/m/<token>; the token names what it opens (pay, track, store, cart) and the server
-- works out the address when the customer taps it (the store's own domain, its CoCo address, the
-- payment page), so a store that changes its domain or slug never breaks a sent button.
-- A platform table like pay_codes (no row security): a tap is looked up before its store is known.
CREATE TABLE IF NOT EXISTS message_links (
    token TEXT PRIMARY KEY,
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('pay', 'track', 'store', 'cart')),
    ref TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- One link per thing (a store's home, an order's page, a cart): reused by every message about it, so
-- the table grows with orders and carts, never with messages.
CREATE UNIQUE INDEX IF NOT EXISTS message_links_target ON message_links (tenant_id, kind, ref);
