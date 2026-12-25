// No fake settings (owner, 2026-12-25): every key the dashboard saves (`settings-store.ts`) is read by the
// server. Run by CI: node tools/settings-check.mjs
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Keys the server does not read, with who does. */
const ELSEWHERE = {
  returnWindowDays: 'the return wizard warns past it (ReturnWizardModal)',
  tokenSaved: 'an answer of the API, never a setting',
};

const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(dir, f.name)) : [join(dir, f.name)]));
// numbers.go only checks the values, so a key named there alone is still a fake setting.
const server = ['services/api/internal', 'services/api/migrations']
  .flatMap(files)
  .filter((f) => /\.(go|up\.sql)$/.test(f) && !/_test\.go$|settings[\\/]numbers\.go$/.test(f));
const read = new Set(server.flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/(?:json:"|')([a-zA-Z0-9]+)/g)].map((m) => m[1])));

const types = readFileSync('apps/admin-dashboard/src/lib/settings-store.ts', 'utf8').split('export const settingsStore')[0];
const keys = [...new Set([...types.matchAll(/^ +([a-zA-Z0-9]+)\??:/gm)].map((m) => m[1]))];
const fake = keys.filter((k) => !read.has(k) && !ELSEWHERE[k]);
if (keys.length < 40 || fake.length) {
  console.error(fake.length ? `Settings nothing reads: ${fake.join(', ')}` : `Only ${keys.length} settings found: settings-store.ts changed shape.`);
  process.exit(1);
}
console.log(`settings-check: ${keys.length} settings, all read.`);
