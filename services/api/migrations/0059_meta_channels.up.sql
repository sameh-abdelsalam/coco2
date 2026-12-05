-- Meta channels (WhatsApp Cloud API, Messenger, Instagram) for the unified inbox (docs/17).
-- meta_channel_routes and meta_inbound hold no merchant content beyond ids and the raw webhook
-- body; they have no RLS because the public webhook must map an incoming id to its store before
-- any tenant is known. Every merchant table below is tenant-scoped with forced RLS.

-- Which store owns a page / phone number / Instagram account. One external id, one store.
CREATE TABLE IF NOT EXISTS meta_channel_routes (
    external_id TEXT PRIMARY KEY,
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE
);

-- Raw webhook bodies, written by the webhook after the signature check, read by the worker.
CREATE TABLE IF NOT EXISTS meta_inbound (
    id BIGSERIAL PRIMARY KEY,
    body JSONB NOT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    processed_at TIMESTAMPTZ,
    error TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_meta_inbound_pending ON meta_inbound(id) WHERE processed_at IS NULL;

CREATE TABLE IF NOT EXISTS meta_channels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('whatsapp', 'messenger', 'instagram')),
    external_id TEXT NOT NULL UNIQUE REFERENCES meta_channel_routes(external_id) ON DELETE CASCADE,
    name TEXT NOT NULL DEFAULT '',
    sealed_token BYTEA NOT NULL,
    status TEXT NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'needs_reconnect')),
    connected_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_meta_channels_tenant ON meta_channels(tenant_id);

CREATE TABLE IF NOT EXISTS conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    channel_id UUID NOT NULL REFERENCES meta_channels(id) ON DELETE CASCADE,
    contact_external_id TEXT NOT NULL,
    contact_name TEXT NOT NULL DEFAULT '',
    contact_phone TEXT NOT NULL DEFAULT '',
    last_message_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_customer_message_at TIMESTAMPTZ,
    unread INT NOT NULL DEFAULT 0,
    UNIQUE (channel_id, contact_external_id)
);
CREATE INDEX IF NOT EXISTS idx_conversations_list ON conversations(tenant_id, last_message_at DESC);

CREATE TABLE IF NOT EXISTS messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    channel_id UUID NOT NULL REFERENCES meta_channels(id) ON DELETE CASCADE,
    external_id TEXT NOT NULL,
    direction TEXT NOT NULL CHECK (direction IN ('in', 'out')),
    kind TEXT NOT NULL DEFAULT 'text',
    text TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'received',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (channel_id, external_id)
);
CREATE INDEX IF NOT EXISTS idx_messages_thread ON messages(tenant_id, conversation_id, created_at);

DO $$
DECLARE t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY['meta_channels', 'conversations', 'messages'] LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
        EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_%s ON %I', t, t);
        EXECUTE format('CREATE POLICY tenant_isolation_%s ON %I USING (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid)', t, t);
    END LOOP;
END $$;
