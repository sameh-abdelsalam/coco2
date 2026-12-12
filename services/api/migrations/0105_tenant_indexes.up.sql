-- Tenant-leading indexes for the tables that had none. Deleting a store cascades from
-- tenants into every tenant table (billing/purge.go, and its phone_outcomes/phone_blocks
-- deletes by tenant_id): without an index starting at tenant_id each cascade reads the whole
-- table, and phone_outcomes holds every store's finished orders. The ad_links list
-- (ads/links.go) also reads one store newest first with no index to serve it.
CREATE INDEX IF NOT EXISTS idx_return_items_tenant_case ON return_items (tenant_id, return_case_id);
CREATE INDEX IF NOT EXISTS idx_tracking_events_tenant ON tracking_events (tenant_id);
CREATE INDEX IF NOT EXISTS idx_pay_codes_tenant ON pay_codes (tenant_id);
CREATE INDEX IF NOT EXISTS idx_ad_link_codes_tenant ON ad_link_codes (tenant_id);
CREATE INDEX IF NOT EXISTS idx_ad_links_tenant_created ON ad_links (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_meta_channel_routes_tenant ON meta_channel_routes (tenant_id);
CREATE INDEX IF NOT EXISTS idx_meta_outbox_tenant ON meta_outbox (tenant_id);
CREATE INDEX IF NOT EXISTS idx_meta_comment_answers_tenant ON meta_comment_answers (tenant_id);
CREATE INDEX IF NOT EXISTS idx_meta_comment_post_rules_tenant ON meta_comment_post_rules (tenant_id);
CREATE INDEX IF NOT EXISTS idx_phone_outcomes_tenant ON phone_outcomes (tenant_id);
CREATE INDEX IF NOT EXISTS idx_phone_blocks_tenant ON phone_blocks (tenant_id, phone);
CREATE INDEX IF NOT EXISTS idx_wa_contacts_tenant ON wa_contacts (tenant_id);
