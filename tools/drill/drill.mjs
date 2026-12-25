// The no-downtime drill (server review 2026-12-21), against a throwaway copy on this machine only:
// steady reads, writes and one live dashboard stream through nginx while the steps of a deploy run
// (each API restarted in turn, the workers, nginx reloads). Passes when no request failed and the
// stream missed no change. Usage: node drill.mjs <creds: line 1 owner token, line 2 store key> [rounds]
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const BASE = 'http://127.0.0.1:8088';
const [token, key] = readFileSync(process.argv[2], 'utf8').trim().split('\n');
const rounds = Number(process.argv[3] ?? 6);
const owner = { Authorization: `Bearer ${token}` };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const failed = [];
const times = [];
let requests = 0;
let resent = 0;
let on = true;

// An nginx reload closes connections that wait unused. A read sent on one at that very moment is sent
// again once on a new connection, as every browser does by itself (RFC 9110, 9.2.2); a write never is.
async function get(url, init) {
  try {
    return await fetch(url, init);
  } catch (e) {
    if (init.method || e.cause?.code !== 'UND_ERR_SOCKET') throw e;
    resent++;
    return fetch(url, init);
  }
}

async function send(name, path, init = {}) {
  requests++;
  const at = Date.now();
  try {
    const res = await get(BASE + path, { ...init, signal: AbortSignal.timeout(30_000) });
    await res.arrayBuffer();
    times.push(Date.now() - at);
    if (!res.ok) failed.push(`${new Date(at).toISOString()} ${name} ${res.status}`);
    return res.ok;
  } catch (e) {
    failed.push(`${new Date(at).toISOString()} ${name} ${e.cause?.code ?? e.message}`);
    return false;
  }
}

async function loop(name, everyMs, path, init) {
  while (on) {
    await send(name, path, init);
    await sleep(everyMs);
  }
}

let saved = 0;
async function writes() {
  while (on) {
    const body = JSON.stringify({ name: `drill ${saved}`, slug: `drill-${Date.now()}`, status: 'published' });
    const headers = { ...owner, 'Content-Type': 'application/json' };
    if (await send('save', '/api/v1/admin/categories', { method: 'POST', headers, body })) saved++;
    await sleep(50);
  }
}

// The dashboard's stream: comes back at once with the id of the last event it got.
let seen = 0;
let resets = 0;
let connects = 0;
let lastId = '';
let listening = true;
async function stream() {
  while (listening) {
    try {
      const headers = { ...owner, ...(lastId ? { 'Last-Event-ID': lastId } : {}) };
      const res = await fetch(`${BASE}/api/v1/events`, { headers });
      if (!res.ok) throw new Error(String(res.status));
      connects++;
      let buffer = '';
      for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
        buffer += chunk;
        const parts = buffer.split('\n\n');
        buffer = parts.pop();
        for (const p of parts) {
          lastId = /^id: (.+)$/m.exec(p)?.[1] ?? lastId;
          if (p.includes('"event":"categories.changed"')) seen++;
          if (p.includes('"event":"reset"')) resets++;
        }
      }
    } catch {
      // cut or refused: comes back below
    }
    await sleep(200);
  }
}

const run = (...cmd) => execFileSync('sudo', cmd, { stdio: 'inherit' });
async function restartApi(unit, port) {
  run('systemctl', 'restart', '--no-block', unit);
  await sleep(100);
  for (let i = 0; i < 300; i++) {
    const active = execFileSync('systemctl', ['show', unit, '-p', 'SubState', '--value']).toString().trim();
    const up = active === 'running' && (await fetch(`http://127.0.0.1:${port}/healthz`).then((r) => r.ok).catch(() => false));
    if (up) return;
    await sleep(100);
  }
  throw new Error(`${unit} did not come back`);
}

const store = { headers: { 'X-Store-Key': key } };
stream();
await sleep(1000);
const traffic = [
  loop('store products', 60, '/api/v1/storefront/products', store),
  loop('store config', 60, '/api/v1/storefront/config', store),
  loop('orders', 60, '/api/v1/admin/orders', { headers: owner }),
  loop('report', 60, '/api/v1/admin/reports/insights', { headers: owner }),
  loop('settings', 60, '/api/v1/admin/settings', { headers: owner }),
  writes(),
];
await sleep(2000);
for (let i = 0; i < rounds; i++) {
  await restartApi('coco-api', 8080);
  await restartApi('coco-api-b', 8081);
  run('systemctl', 'restart', 'coco-worker');
  run('systemctl', 'restart', 'coco-worker-b');
  run('nginx', '-s', 'reload');
  await sleep(1500);
}
on = false;
await Promise.all(traffic);
await sleep(2000); // the last events
listening = false;

times.sort((a, b) => a - b);
const p = (q) => times[Math.floor((times.length - 1) * q)];
console.log(`rounds ${rounds}: ${requests} requests, ${failed.length} failed, ${resent} sent again; p50 ${p(0.5)} ms, p99 ${p(0.99)} ms, longest ${p(1)} ms`);
console.log(`live stream: ${saved} saves, ${seen} announced, ${connects} connects, ${resets} resets`);
for (const f of failed.slice(0, 40)) console.log(`FAILED ${f}`);
process.exit(failed.length === 0 && seen >= saved && resets === 0 ? 0 : 1);
