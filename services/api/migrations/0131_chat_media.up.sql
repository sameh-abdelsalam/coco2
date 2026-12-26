-- Pictures, videos and voice notes in the chats (owner, 2026-12-26). A file lives in object storage
-- under media_key; media_source is where Meta holds an incoming one until the worker copies it, and
-- is emptied after that (copied, or given up on).
ALTER TABLE messages
    ADD COLUMN IF NOT EXISTS media_key TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS media_type TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS media_source TEXT NOT NULL DEFAULT '';

-- Incoming files waiting to be copied. Ids only, no merchant content, so one worker reads every
-- store's rows at once (SKIP LOCKED), like meta_outbox: no row security by design.
CREATE TABLE IF NOT EXISTS chat_media_due (
    message_id UUID PRIMARY KEY,
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    attempts INT NOT NULL DEFAULT 0,
    next_try_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    FOREIGN KEY (tenant_id, message_id) REFERENCES messages (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_chat_media_due_next ON chat_media_due (next_try_at);
CREATE INDEX IF NOT EXISTS idx_chat_media_due_tenant ON chat_media_due (tenant_id);
