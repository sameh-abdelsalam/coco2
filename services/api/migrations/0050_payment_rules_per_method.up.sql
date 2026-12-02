-- Every payment rule lives on its payment method (owner, 2026-12-02): the transfer time, the
-- automatic reminder and the deposit move from the store's settings onto each transfer method
-- (settings.prepay), and the cash on delivery fee moves from the shipping methods' policies onto the
-- cash on delivery app (its extraFee), the only place it is kept now. Store by store (row security).
DO $$
DECLARE
    t RECORD;
    flow JSONB;
    conf JSONB;
    rule TEXT;
    fee NUMERIC;
BEGIN
    FOR t IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.current_tenant_id', t.id::text, true);
        SELECT COALESCE(order_flow, '{}'::jsonb), COALESCE(confirmation, '{}'::jsonb) INTO flow, conf
          FROM store_settings WHERE tenant_id = t.id;
        flow := COALESCE(flow, '{}'::jsonb);
        conf := COALESCE(conf, '{}'::jsonb);
        rule := COALESCE(NULLIF(flow->>'depositRule', ''), 'shipping');

        UPDATE integrations
           SET settings = settings || jsonb_build_object('prepay', jsonb_build_object(
                 'mode', CASE WHEN COALESCE((flow->>'depositEnabled')::boolean, true) THEN 'choice' ELSE 'full' END,
                 'depositRule', rule,
                 'depositValue', CASE WHEN rule = 'fixed' THEN COALESCE((flow->>'depositValue')::numeric, 0) ELSE 0 END,
                 'depositPercent', CASE WHEN rule = 'percent' THEN COALESCE((flow->>'depositValue')::numeric, 0) ELSE 0 END,
                 'defaultChoice', 'full',
                 'timeoutMinutes', GREATEST(COALESCE((flow->>'transferTimeoutMinutes')::int, 10), 1),
                 'reminderAuto', COALESCE((conf->>'transferReminderAuto')::boolean, true),
                 'reminderMinutes', GREATEST(COALESCE((conf->>'transferReminderMinutes')::int, 5), 1)))
         WHERE tenant_id = t.id AND kind = 'payment' AND id <> 'cod' AND NOT (settings ? 'prepay');

        -- The highest cash on delivery fee a shipping method set goes to the cash on delivery app
        -- when it has none of its own.
        SELECT MAX((settings->'policies'->>'codFee')::numeric) INTO fee
          FROM integrations WHERE tenant_id = t.id AND kind = 'shipping' AND settings->'policies' ? 'codFee';
        IF fee IS NOT NULL AND fee > 0 THEN
            UPDATE integrations SET settings = jsonb_set(settings, '{extraFee}', to_jsonb(fee))
             WHERE tenant_id = t.id AND id = 'cod' AND COALESCE((settings->>'extraFee')::numeric, 0) = 0;
        END IF;
        UPDATE integrations SET settings = settings #- '{policies,codFee}'
         WHERE tenant_id = t.id AND kind = 'shipping' AND settings->'policies' ? 'codFee';
    END LOOP;
    PERFORM set_config('app.current_tenant_id', '', true);
END $$;
