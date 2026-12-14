// Docs match the code (owner, 2026-12-12: documentation is updated with every change, so no one has
// to review it again). Fails when the code has something the docs do not name:
// - an API route (chi r.Get/Post/... literal) missing from docs/04_API_CONTRACTS.md
// - a table (CREATE TABLE in a migration) missing from docs/03_DATABASE_SCHEMA.md
// - an environment variable the Go code reads missing from docs/09_ENVIRONMENT.md
// - a package in services/api/internal missing from PROJECT_MAP.md
// - the newest migration number not written in PROJECT_MAP.md
// Run from the repo root: node tools/docs-check.mjs (CI runs it on every pull request).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

process.chdir(decodeURIComponent(new URL('..', import.meta.url).pathname).replace(/^\/(?=[A-Za-z]:)/, ''));
const root = process.cwd();
const read = (p) => readFileSync(join(root, p), 'utf8');
const goFiles = (dir) =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return goFiles(p);
    return p.endsWith('.go') && !p.endsWith('_test.go') ? [p] : [];
  });

const problems = [];
const api = join(root, 'services/api');
const go = goFiles(api).map((p) => ({ p: relative(root, p).replace(/\\/g, '/'), s: readFileSync(p, 'utf8') }));

// Routes: a path is named when its literal appears in docs/04 (any {param} name).
const param = (s) => s.replace(/\{[^}]+\}/g, '{}');
const routesDoc = param(read('docs/04_API_CONTRACTS.md'));
for (const { p, s } of go) {
  for (const m of s.matchAll(/\b\w+\.(Get|Post|Put|Patch|Delete|Method|Handle|HandleFunc)\("(\/[^"]+)"/g)) {
    const route = param(m[2]);
    // A short sub-path is named when docs/04 writes it after "..." or "/" in a list.
    if (!routesDoc.includes(route)) problems.push(`docs/04 does not name route ${m[1].toUpperCase()} ${m[2]} (${p})`);
  }
}

// Tables.
const schemaDoc = read('docs/03_DATABASE_SCHEMA.md');
const migDir = join(api, 'migrations');
const migs = readdirSync(migDir).filter((f) => f.endsWith('.up.sql'));
const sql = migs.map((f) => readFileSync(join(migDir, f), 'utf8')).join('\n');
const dropped = new Set([...sql.matchAll(/drop table\s+(?:if exists\s+)?(?:\w+\.)?(\w+)/gi)].map((m) => m[1]));
for (const m of new Set([...sql.matchAll(/create table\s+(?:if not exists\s+)?(?:\w+\.)?(\w+)/gi)].map((m) => m[1]))) {
  if (!dropped.has(m) && !schemaDoc.includes(m)) problems.push(`docs/03 does not name table ${m}`);
}

// Environment variables read by the Go code.
const envDoc = read('docs/09_ENVIRONMENT.md');
const envs = new Set();
for (const { s } of go) {
  for (const m of s.matchAll(/(?:Getenv|LookupEnv|env\w*)\("([A-Z][A-Z0-9_]+)"/g)) envs.add(m[1]);
}
for (const e of envs) if (!envDoc.includes(e)) problems.push(`docs/09 does not name environment variable ${e}`);

// Packages and the newest migration in the project map.
const map = read('PROJECT_MAP.md');
for (const pkg of readdirSync(join(api, 'internal'))) {
  if (statSync(join(api, 'internal', pkg)).isDirectory() && !map.includes(`\`${pkg}\``) && !map.includes(`\`${pkg}/*\``)) {
    problems.push(`PROJECT_MAP.md does not name package services/api/internal/${pkg}`);
  }
}
const newest = migs.map((f) => f.slice(0, 4)).sort().at(-1);
if (!map.includes(`\`${newest}\``)) problems.push(`PROJECT_MAP.md does not give the newest migration \`${newest}\``);

if (problems.length) {
  console.error(`Docs do not match the code (${problems.length}). Update them in this pull request:`);
  for (const p of problems) console.error(`- ${p}`);
  process.exit(1);
}
console.log('docs-check: routes, tables, environment, packages and migrations are documented');
