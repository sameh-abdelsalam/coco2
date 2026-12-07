// Stop hook: refreshes the graphify code map after a turn so `graphify query` stays accurate.
// Runs only when source files changed since the last refresh, and never fails the turn.
import { execFile } from 'node:child_process';
import { existsSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.env.CLAUDE_PROJECT_DIR || 'D:/koko';
const graphify = join(root, 'tools', 'graphify.py');
const stamp = join(root, 'graphify-out', '.last-update');
const srcs = [join(root, 'apps', 'admin-dashboard', 'src'), join(root, 'services', 'api', 'internal')].filter((d) => existsSync(d));

if (!existsSync(graphify) || srcs.length === 0) process.exit(0);

// On Windows the bare "python" name can be the Microsoft Store stub; prefer an installed Python.
const pyDir = join(process.env.LOCALAPPDATA || '', 'Programs', 'Python');
const installed = existsSync(pyDir)
  ? readdirSync(pyDir)
      .filter((d) => /^Python3\d+$/.test(d))
      .sort((a, b) => Number(b.slice(7)) - Number(a.slice(7)))
      .map((d) => join(pyDir, d, 'python.exe'))
      .find((p) => existsSync(p))
  : undefined;
const python = installed || 'python';

const last = existsSync(stamp) ? statSync(stamp).mtimeMs : 0;

/** True when any file under `dir` changed after the last refresh. */
const changedSince = (dir) =>
  readdirSync(dir, { withFileTypes: true }).some((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? changedSince(p) : statSync(p).mtimeMs > last;
  });

if (!srcs.some(changedSince)) process.exit(0);

execFile(python, [graphify, 'update', '.'], { cwd: root, timeout: 300000 }, (err) => {
  // Stamp only a successful refresh, so a failed one is retried next turn instead of hidden.
  if (err) process.exit(0);
  try {
    writeFileSync(stamp, new Date().toISOString());
  } catch {
    // Ignore: the next turn will try again.
  }
  process.exit(0);
});
