// Handoff status: the real state of the work, read from the machine itself, so a session that takes
// over (any account, any model, any tool) sees what is actually there even when the previous one
// was cut before writing anything (owner, 2026-12-02: "a world-class system for switching").
// It reads only: git worktrees, uncommitted and unpushed work, every plan's next unit, open pull
// requests. Run: node tools/handoff-status.mjs   (also shown by the SessionStart hook).
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Argument arrays only: a branch name is data, never shell text.
const raw = (args, cwd, timeout = 8000) => {
  try {
    return execFileSync(args[0], args.slice(1), { cwd, encoding: 'utf8', timeout, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return null;
  }
};
const run = (args, cwd, timeout) => raw(args, cwd, timeout)?.trim() ?? null;

const out = [];
const worktrees = [];
let cur = null;
for (const line of (run(['git', 'worktree', 'list', '--porcelain']) ?? '').split('\n')) {
  if (line.startsWith('worktree ')) worktrees.push((cur = { path: line.slice(9), branch: '(detached)' }));
  else if (line.startsWith('branch ') && cur) cur.branch = line.slice(7).replace('refs/heads/', '');
}

out.push('HANDOFF STATUS (read from git now, not from notes)');
for (const w of worktrees) {
  if (!existsSync(w.path)) {
    out.push(`- ${w.path}: folder missing (run: git worktree prune)`);
    continue;
  }
  const head = run(['git', 'log', '-1', '--format=%h %cr: %s'], w.path) ?? '?';
  // Porcelain lines start with a two-letter status and a space: never trim them.
  const dirty = (raw(['git', 'status', '--porcelain'], w.path) ?? '').split(/\r?\n/).filter(Boolean);
  // Pushed means: this branch's own copy on GitHub has every local commit.
  const upstream = w.branch !== '(detached)' && run(['git', 'rev-parse', '--verify', '--quiet', `origin/${w.branch}`], w.path) ? `origin/${w.branch}` : null;
  const unpushed = upstream ? Number(run(['git', 'rev-list', '--count', `${upstream}..HEAD`], w.path) ?? 0) : null;
  const behindMain = Number(run(['git', 'rev-list', '--count', 'HEAD..origin/main'], w.path) ?? 0);
  out.push(`- ${w.path.replace(/\\/g, '/')}  [${w.branch}]  ${head}`);
  const facts = [];
  facts.push(dirty.length ? `${dirty.length} uncommitted: ${dirty.slice(0, 6).map((l) => l.slice(3)).join(', ')}${dirty.length > 6 ? ', ...' : ''}` : 'clean');
  facts.push(upstream ? (unpushed ? `${unpushed} commit(s) not pushed` : 'pushed') : 'no upstream (never pushed)');
  if (behindMain) facts.push(`${behindMain} behind origin/main`);
  out.push(`    ${facts.join(' | ')}`);

  const plans = join(w.path, 'plans', 'handoffs');
  if (existsSync(plans)) {
    for (const f of readdirSync(plans).filter((n) => /^PLAN_.*\.md$/.test(n))) {
      const text = readFileSync(join(plans, f), 'utf8');
      const done = (text.match(/^\s*- \[x\]/gim) ?? []).length;
      const open = text.split(/\r?\n/).filter((l) => /^\s*- \[ \]/.test(l));
      if (!done && !open.length) continue;
      const next = open[0]?.replace(/^\s*- \[ \]\s*/, '').slice(0, 110) ?? 'all units done';
      const log = text.split(/\r?\n/).filter((l) => /^- 20\d\d-/.test(l)).pop()?.slice(0, 140);
      out.push(`    plan ${f}: ${done}/${done + open.length} done; next: ${next}`);
      if (log) out.push(`      last log: ${log}`);
    }
  }
}

const prs = run(['gh', 'pr', 'list', '--state', 'open', '--json', 'number,headRefName,title', '--jq', '.[] | "#\(.number) [\(.headRefName)] \(.title)"'], undefined, 6000);
out.push(prs === null ? 'Open pull requests: (gh not available, check by hand)' : `Open pull requests: ${prs ? '\n' + prs.split('\n').map((l) => '- ' + l).join('\n') : 'none'}`);

process.stdout.write(out.join('\n') + '\n');
