-- WhatsApp subscription messages from the platform number (owner 2026-12-08), each sent once per
-- subscription end: ending7 and ending1 (7 days and 1 day before), ended, and pay (by email: a store that
-- never paid, a day after sign-up; period_end is 'epoch' for it). A platform table, no tenant rows
-- security: only the worker reads and writes it.
CREATE TABLE IF NOT EXISTS subscription_notices (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('pay', 'ending7', 'ending1', 'ended')),
    period_end TIMESTAMPTZ NOT NULL,
    sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (tenant_id, kind, period_end)
);
