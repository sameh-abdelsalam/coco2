-- Automatic answers to Facebook and Instagram post comments (plan M1). Owner 2026-12-05: settings
-- only, no comment list. meta_comment_answers keeps each answered comment once so a retried webhook
-- never answers twice (Meta allows one private reply per comment).
CREATE TABLE IF NOT EXISTS meta_comment_reply (
    tenant_id UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    words TEXT NOT NULL DEFAULT '',
    public_text TEXT NOT NULL DEFAULT '',
    private_text TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS meta_comment_answers (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    channel_id UUID NOT NULL REFERENCES meta_channels(id) ON DELETE CASCADE,
    comment_id TEXT NOT NULL,
    answered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    error TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (channel_id, comment_id)
);
-- A post with its own answer (owner 2026-12-05): used in place of the store rule for that post.
CREATE TABLE IF NOT EXISTS meta_comment_post_rules (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    channel_id UUID NOT NULL REFERENCES meta_channels(id) ON DELETE CASCADE,
    post_id TEXT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    words TEXT NOT NULL DEFAULT '',
    public_text TEXT NOT NULL DEFAULT '',
    private_text TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (channel_id, post_id)
);
CREATE INDEX IF NOT EXISTS idx_meta_comment_answers_at ON meta_comment_answers(answered_at);
DO $$
DECLARE t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY['meta_comment_reply', 'meta_comment_answers', 'meta_comment_post_rules'] LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
        EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_%I ON %I', t, t);
        EXECUTE format('CREATE POLICY tenant_isolation_%I ON %I USING (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid)', t, t);
    END LOOP;
END $$;
