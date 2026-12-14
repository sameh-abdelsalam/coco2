package db

// StoreState is the SQL of a store's subscription state from its tenants row (alias t), owner
// 2026-12-11: 'open' while paid (or in the free week); 'paused' for 3 days after the end (the store
// says it is stopped, nothing runs); 'closed' after that (the store is gone until a payment).
const StoreState = `CASE WHEN t.paid_until > NOW() THEN 'open'
	WHEN t.paid_until > NOW() - INTERVAL '3 days' THEN 'paused' ELSE 'closed' END`

// StoreOpen is the SQL condition of a store whose subscription runs (alias t): workers skip the rest.
// A store the platform stopped or blocked runs nothing either.
const StoreOpen = `(t.status = 'active' AND COALESCE(t.paid_until > NOW(), FALSE))`

// FreeWeek is the SQL condition of an end date that is still the free week's (alias t): a store that
// never paid and has it is, or was, on the free week. An end already passed counts too: restarting a
// stopped store may have moved it to that day (billing.SetStoreStatus). A trial the platform gave
// (tenants.trial_until, billing.GiveTrial) counts as the free week until a plan goes past it.
const FreeWeek = `COALESCE(t.paid_until <= GREATEST(t.created_at + INTERVAL '8 days', NOW(), t.trial_until), TRUE)`
