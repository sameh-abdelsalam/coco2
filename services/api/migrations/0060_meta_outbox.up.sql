-- Replies waiting to go to Meta (docs/17). Ids only, no merchant text, so the sender can pick due
-- rows of every store at once (SKIP LOCKED); the message itself stays in the store's messages row.
CREATE TABLE IF NOT EXISTS meta_outbox (
    message_id UUID PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    attempts INT NOT NULL DEFAULT 0,
    next_try_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_meta_outbox_due ON meta_outbox(next_try_at);

ALTER TABLE messages ADD COLUMN IF NOT EXISTS error TEXT NOT NULL DEFAULT '';
