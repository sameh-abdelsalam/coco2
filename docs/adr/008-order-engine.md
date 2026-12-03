# ADR-008: One order engine on the server

- **Status:** in force. Lifecycle: `../11_ORDER_LIFECYCLE.md`.
- **Decision:** only the engine in `services/api/internal/orders` (`engine*.go`) moves an order between
  statuses or records money for it. Each step checks the rules again and, in one database
  transaction, changes the order, writes the activity log and keeps the money ledger, stock,
  collections and the customer record in step. Screens only show the next steps the server allows.
  Money for an order is written as append-only lines in `order_money_ledger` (ADR-004); payment
  status is computed from those lines, never stored by hand.
- **Why:** the dashboard used to decide (`engine.ts`), so two screens or a phone and a screen could
  disagree, and a half-done change could leave stock or money wrong. One engine in one transaction
  makes every path (dashboard, store, koko Pay, carriers, bulk actions) follow the same rules.
- **Cost:** every new order action must be added to the engine and its tests, never patched in a
  handler or a screen.
