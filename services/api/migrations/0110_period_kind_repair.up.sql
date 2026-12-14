-- Repairs the period_kind backfill of 0109, which never touched a row: it read
-- subscription_payments, a table under forced row security, without setting
-- app.current_tenant_id, so its EXISTS was false for every store and every store
-- that paid before 0109 still reads period_kind = 'trial' (the same trap 0103
-- repaired for 0045 and 0089). Every screen that reads the period kind shows a
-- paid store as a free trial, and GiveTrial's guard (billing/admin.go: a trial
-- never cuts a running paid period) does not see it, so a trial could cut a
-- period the store paid for.
--
-- The same fill as 0109, store by store, but only where the row still says
-- 'trial' and the running period is the one the last paid payment bought: its
-- end sits at that payment's paid_at + months (a renewal paid early stacks from
-- the old end, so the end can sit a little past it; 31 days of slack). A store
-- that was really given a trial after its paid period ended keeps 'trial':
-- giving a trial is logged in platform_actions (action 'trial'), and a store
-- with such a log line after its last payment is left alone. A store that
-- stacked renewals more than 31 days past its last payment is left as it is
-- rather than guessed at.
DO $$
DECLARE t UUID;
BEGIN
    FOR t IN SELECT id FROM tenants WHERE period_kind = 'trial' AND paid_until > NOW() LOOP
        PERFORM set_config('app.current_tenant_id', t::text, true);
        UPDATE tenants SET period_kind = CASE p.method WHEN 'platform' THEN 'manual' ELSE 'paid' END
          FROM (SELECT method, paid_at, months FROM subscription_payments
                 WHERE tenant_id = t AND status = 'paid' AND paid_at IS NOT NULL
                 ORDER BY paid_at DESC LIMIT 1) p
         WHERE tenants.id = t AND tenants.period_kind = 'trial'
           AND tenants.paid_until >= p.paid_at + make_interval(months => p.months) - INTERVAL '2 days'
           AND tenants.paid_until <= p.paid_at + make_interval(months => p.months) + INTERVAL '31 days'
           AND NOT EXISTS (SELECT 1 FROM platform_actions a
                            WHERE a.tenant_id = t AND a.action = 'trial' AND a.created_at > p.paid_at);
    END LOOP;
    PERFORM set_config('app.current_tenant_id', '', true);
END $$;
