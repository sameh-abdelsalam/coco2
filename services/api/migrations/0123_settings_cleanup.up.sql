-- Settings clean-up (owner, 2026-12-17; plans/handoffs/PLAN_SETTINGS_SETUP.md): settings that were
-- saved but changed nothing are deleted. The store's old look (store_settings.style) goes; Google
-- offline conversions, the Google Ads conversion ID and Tag Manager container, and the typed ad
-- spend leave tracking (the server's ad_spend is the one spend); the shipping keys isDefault,
-- deliveryDays, collectsCash, pickupAddress and accountNumber leave every method. The confirm
-- reminder's quiet hours become the store's one quiet hours ({enabled, from, to}), shared with the
-- cart messages. Store by store (row security).
DO $$
DECLARE
    t RECORD;
BEGIN
    FOR t IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.current_tenant_id', t.id::text, true);
        UPDATE store_settings
           SET tracking = (tracking - 'googleOffline' - 'spend')
                 || CASE WHEN tracking ? 'google'
                         THEN jsonb_build_object('google', (tracking->'google') - 'adsConversionId' - 'gtmId')
                         ELSE '{}'::jsonb END,
               wa_messages = CASE
                   WHEN jsonb_typeof(wa_messages->'quiet') = 'object'
                       THEN jsonb_set(wa_messages, '{quiet,enabled}', 'true'::jsonb)
                   WHEN wa_messages ? 'quiet'
                       THEN jsonb_set(wa_messages, '{quiet}', '{"enabled": false, "from": 23, "to": 9}'::jsonb)
                   -- Never chose for the reminders: keep the cart messages' own choice.
                   WHEN jsonb_typeof(cart_recovery->'quietHours') = 'object'
                       THEN wa_messages || jsonb_build_object('quiet', cart_recovery->'quietHours')
                   ELSE wa_messages END,
               cart_recovery = cart_recovery - 'quietHours'
         WHERE tenant_id = t.id;
        UPDATE integrations
           SET settings = settings - 'isDefault' - 'deliveryDays' - 'collectsCash' - 'pickupAddress' - 'accountNumber'
         WHERE tenant_id = t.id;
    END LOOP;
END $$;

ALTER TABLE store_settings DROP COLUMN IF EXISTS style;
