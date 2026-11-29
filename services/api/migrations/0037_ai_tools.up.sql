-- The merchant's own AI tool (ChatGPT, Claude, Gemini...) connected to the store through koko's
-- MCP server (storefront plan S3c, owner 2026-11-29). A token opens only the store's design tools;
-- only its SHA-256 is kept.
CREATE TABLE IF NOT EXISTS ai_tool_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    token_hash BYTEA NOT NULL UNIQUE,
    token_end TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_used_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS ai_tool_tokens_by_tenant ON ai_tool_tokens (tenant_id);
-- Looked up by its hash before the store is known (like store keys): no row security.
