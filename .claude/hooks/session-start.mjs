// SessionStart hook: hands every new, resumed or compacted session the baton (D:/koko/NOW.md),
// so an account that takes over after another one's limit continues the work instead of reviewing
// the whole project again (owner, 2026-11-30). NOW.md lives in the main checkout, outside git, so
// sessions in any worktree read and write the same copy.
import { execSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

let source = 'startup';
try {
  source = JSON.parse(readFileSync(0, 'utf8') || '{}').source ?? 'startup';
} catch {
  // No or invalid input: a normal start.
}

// The main checkout, also from a worktree: the parent of the shared .git folder.
let root = process.cwd();
try {
  root = dirname(execSync('git rev-parse --path-format=absolute --git-common-dir', { encoding: 'utf8' }).trim());
} catch {
  // Not in git: use the current folder.
}
const nowPath = join(root, 'NOW.md');
const template = [root, process.cwd()].map((d) => join(d, 'docs', 'NOW_TEMPLATE.md')).find((p) => existsSync(p));
if (!existsSync(nowPath) && template) copyFileSync(template, nowPath);
const now = existsSync(nowPath) ? readFileSync(nowPath, 'utf8').split(/\r?\n/).slice(0, 120).join('\n') : '(NOW.md missing)';

const lines = [
  `koko start: the baton is ${nowPath.replace(/\\/g, '/')} (shown below). Continue from it; do not review the project again.`,
  '- The whole project in one page: PROJECT_MAP.md. Rules: CLAUDE.md. Read only the files your step needs.',
  '- Taking over a lane: continue its "Next" step in its worktree. A new task: add a lane first (worktree, branch, files).',
  '- After every finished step update your lane in NOW.md (done, exact next step) before going on.',
];
if (source === 'compact') {
  lines.push('- This session was just compacted: update your lane in NOW.md now so nothing is lost.');
}
// The real state from git (worktrees, uncommitted and unpushed work, each plan's next unit, open
// pull requests), so a lane that a cut session never updated still shows what is really there.
let status = '';
const tool = [process.cwd(), root].map((d) => join(d, 'tools', 'handoff-status.mjs')).find((p) => existsSync(p));
if (tool) {
  try {
    status = execSync(`node "${tool}"`, { encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    status = '(handoff status could not be read; run: node tools/handoff-status.mjs)';
  }
}
lines.push(
  '- If the lane and the HANDOFF STATUS disagree, the status is the truth: fix the lane first.',
  '',
  status,
  now,
);

process.stdout.write(
  JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: lines.join('\n') } }),
);
