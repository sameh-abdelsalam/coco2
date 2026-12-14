# ADR-013: Tenant isolation by forced row-level security

- **Status:** in force.
- **Context:** one database holds every store; a missing `tenant_id` filter in one query would
  leak or change another store's data, and code review alone cannot hold that line forever.
- **Decision:** tenant tables carry `tenant_id` and forced PostgreSQL row-level security on
  `app.current_tenant_id`, set for the transaction by `db.WithTenantTx`. The application role
  is not a superuser, so the policy applies to it. Tables without row security are the named
  exceptions only: platform tables, lookups made before the store is known (payment codes, ad
  link codes, AI tokens, store domains), worker lists with ids only, and the shared phone
  ledgers read through `platform_rating` (docs/03 section 3.10). Composite
  `(tenant_id, parent)` foreign keys stop a child row naming another store's parent.
- **Consequences:** a forgotten filter returns nothing instead of another store's rows.
  Migration-time and worker code must set the tenant per store or it reads nothing (the trap
  behind migrations `0103` and `0110`); platform-wide reads need an explicit, gated policy.
