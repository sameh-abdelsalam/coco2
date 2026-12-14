package db

// StoreState is the SQL of a store's subscription state from its tenants row (alias t), owner
// 2026-12-11: 'open' while paid (or in the free week); 'paused' for 3 days after the end (the store
// says it is stopped, nothing runs); 'closed' after that (the store is gone until a payment).
const StoreState = `CASE WHEN t.paid_until > NOW() THEN 'open'
	WHEN t.paid_until > NOW() - INTERVAL '3 days' THEN 'paused' ELSE 'closed' END`

// StoreOpen is the SQL condition of a store whose subscription runs (alias t): workers skip the rest.
// A store the platform stopped or blocked runs nothing either.
const StoreOpen = `(t.status = 'active' AND COALESCE(t.paid_until > NOW(), FALSE))`

// OnTrial is the SQL condition of a store whose current period is a free trial (alias t): the
// sign-up week or a trial the platform gave (tenants.period_kind, owner 2026-12-14).
const OnTrial = `(t.period_kind = 'trial')`
