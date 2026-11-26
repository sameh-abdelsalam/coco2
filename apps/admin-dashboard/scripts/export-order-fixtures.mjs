// Exports the dashboard's sample orders with the results the frontend engine gives for each one,
// so the Go backend can prove it gives exactly the same results (the parity test).
//
// Run from apps/admin-dashboard:  node scripts/export-order-fixtures.mjs
// Writes services/api/testdata/orders.json. Re-run whenever the sample orders or the engine change.
//
// The sample orders are built relative to the current time, so the file records `generatedAt`;
// tests that depend on time must use it as "now".
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outFile = resolve(root, '../../services/api/testdata/orders.json')

// Loads the real TypeScript modules (with the "@/..." paths) without starting a browser.
const vite = await createServer({ root, configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom', resolve: { alias: { '@': resolve(root, 'src') } } })
try {
  const load = (path) => vite.ssrLoadModule(path)
  const { INITIAL_ORDERS_DATA } = await load('/src/lib/orders-data.ts')
  const { withDerived } = await load('/src/lib/order-flow/derive.ts')
  const { moneySummary } = await load('/src/lib/order-flow/ledger.ts')
  const { availableActions, needsActionReason, refundDue, waitsForTransfer } = await load('/src/lib/order-flow/rules.ts')
  const { returnsStore } = await load('/src/lib/returns-store.ts')
  const { settingsStore } = await load('/src/lib/settings-store.ts')

  const orders = INITIAL_ORDERS_DATA.map((input) => {
    const o = withDerived(input)
    return {
      input,
      expected: {
        statusView: o.statusView,
        deliveryStatusLabel: o.deliveryStatusLabel,
        paymentStatus: o.paymentStatus,
        paymentStatusLabel: o.paymentStatusLabel,
        paidAmount: o.paidAmount,
        moneySummary: moneySummary(o),
        needsActionReason: needsActionReason(o) ?? null,
        waitsForTransfer: waitsForTransfer(o),
        refundDue: refundDue(o),
        // In the order the dashboard shows them.
        actions: availableActions(o).map(({ rule, blocked }) => ({
          id: rule.id,
          label: rule.label,
          group: rule.group,
          blocked: blocked ?? null,
          needsPin: rule.needsPin === true,
        })),
      },
    }
  })

  const fixture = {
    generatedAt: new Date().toISOString(),
    source: 'apps/admin-dashboard/scripts/export-order-fixtures.mjs',
    money: 'Amounts are Egyptian pounds as the dashboard holds them; Go compares them as piasters.',
    settings: settingsStore.getAll()[0] ?? null,
    returnCases: returnsStore.getAll(),
    orders,
  }
  mkdirSync(dirname(outFile), { recursive: true })
  writeFileSync(outFile, JSON.stringify(fixture, null, 2) + '\n')
  console.log(`Wrote ${orders.length} orders to ${outFile}`)
} finally {
  await vite.close()
}
