-- Every transfer goes through one app, CoCo Pay (owner, 2027-01-02): the accounts of Vodafone Cash and
-- InstaPay move to it, with one set of rules. What the customer pays ahead becomes three options, each with
-- its own reward; the old transfer discount becomes the whole order's. Store by store (row security).
DO $$
DECLARE
    t RECORD;
    o RECORD;
    acc JSONB;
    pre JSONB;
    rule TEXT;
    m TEXT;
    part JSONB;
BEGIN
    FOR t IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.current_tenant_id', t.id::text, true);
        -- The one the customers see now gives the rules.
        SELECT * INTO o FROM integrations WHERE tenant_id = t.id AND id IN ('vodafone_cash', 'instapay') AND installed
          ORDER BY enabled DESC, id DESC LIMIT 1;
        IF FOUND THEN
            SELECT COALESCE(jsonb_agg(DISTINCT a), '[]'::jsonb) INTO acc
              FROM integrations i, jsonb_array_elements_text(CASE WHEN jsonb_typeof(i.settings->'accounts') = 'array' THEN i.settings->'accounts' ELSE '[]'::jsonb END) a
             WHERE i.tenant_id = t.id AND i.id IN ('vodafone_cash', 'instapay') AND i.installed AND (i.enabled OR NOT o.enabled) AND btrim(a) <> '';
            pre := COALESCE(NULLIF(o.settings->'prepay', 'null'::jsonb), '{}'::jsonb);
            m := COALESCE(NULLIF(pre->>'mode', ''), 'choice');
            rule := COALESCE(NULLIF(pre->>'depositRule', ''), 'shipping');
            part := jsonb_build_object('on', m <> 'full');
            INSERT INTO integrations (id, tenant_id, kind, name, installed, enabled, settings)
            VALUES ('coco_pay', t.id, 'payment', 'تحويل إلكتروني', true, o.enabled,
                (o.settings - 'prepay' - 'prepaidDiscount' - 'accounts') || jsonb_build_object('accounts', acc, 'prepay',
                    (pre - 'mode' - 'depositMinOrder') || jsonb_build_object(
                        'full', jsonb_build_object('on', m <> 'deposit', 'discountPercent', COALESCE((o.settings->>'prepaidDiscount')::numeric, 0)),
                        'shipping', CASE WHEN rule = 'shipping' THEN part ELSE '{"on": false}'::jsonb END,
                        'deposit', CASE WHEN rule <> 'shipping' THEN part ELSE '{"on": false}'::jsonb END,
                        'depositRule', CASE WHEN rule = 'fixed' THEN 'fixed' ELSE 'percent' END,
                        'defaultChoice', CASE WHEN m <> 'deposit' AND COALESCE(pre->>'defaultChoice', 'full') = 'full' THEN 'wallet' WHEN rule = 'shipping' THEN 'shipping' ELSE 'deposit' END,
                        'partMinOrder', COALESCE((pre->>'depositMinOrder')::numeric, 0))))
            ON CONFLICT (tenant_id, id) DO NOTHING;
        END IF;
        DELETE FROM integrations WHERE tenant_id = t.id AND id IN ('vodafone_cash', 'instapay');
        UPDATE orders SET transfer = jsonb_set(transfer, '{channel}', '"coco_pay"')
         WHERE tenant_id = t.id AND transfer->>'channel' IN ('vodafone_cash', 'instapay');
        UPDATE storefront_carts SET payment_method = 'coco_pay' WHERE tenant_id = t.id AND payment_method IN ('vodafone_cash', 'instapay');
    END LOOP;
    PERFORM set_config('app.current_tenant_id', '', true);
END $$;
