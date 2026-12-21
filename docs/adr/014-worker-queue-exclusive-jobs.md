# ADR-014: Worker queues in PostgreSQL, one runner per job

- **Status:** in force.
- **Context:** background work (WhatsApp and Meta sending, webhook deliveries, order timers,
  carts, carriers, ads, domains, notices) must survive restarts, never send twice, and keep
  working when Redis is down. Two worker copies run so one can take over.
- **Decision:** queues are PostgreSQL outbox and due tables (`whatsapp_outbox`, `meta_outbox`,
  `meta_inbound`, `webhook_deliveries`, `ad_events`, `wa_outbox_due`, `orders_sweep_due`, `webhooks_due`, `ads_due`; one `db.DueList` reads them),
  written in the same transaction as the change that caused them. Workers claim rows with
  `FOR UPDATE SKIP LOCKED`, retry with bounded attempts and growing waits, and every job runs
  under `db.Exclusive` (a PostgreSQL advisory lock per job name), so exactly one worker copy
  runs it and the other takes over if it stops. Redis carries live events and rate limits,
  never the queue.
- **Consequences:** no message is lost between a save and its sending, and a Redis outage does
  not stop sending. The cost is polling due tables on a ticker and keeping each job idempotent,
  because a crash between sending and recording can retry the row.
