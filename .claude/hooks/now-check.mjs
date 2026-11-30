// Stop hook: a turn that changed code or committed must leave the baton (D:/koko/NOW.md) newer than
// that work, so an account cut by its limit hands over the exact next step (owner, 2026-11-30).
// It asks once per turn (stop_hook_active), and stays silent when nothing changed.
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

let input = {};
try {
  input = JSON.parse(readFileSync(0, 'utf8') || '{}');
} catch {
  // No input: check as usual.
}
if (input.stop_hook_active) process.exit(0);

const git = (cmd) => execSync(`git ${cmd}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
try {
  const root = dirname(git('rev-parse --path-format=absolute --git-common-dir'));
  const top = git('rev-parse --show-toplevel');
  const nowPath = join(root, 'NOW.md');
  const nowTime = existsSync(nowPath) ? statSync(nowPath).mtimeMs : 0;

  // The newest work in this checkout: the last commit of a work branch (a pulled main is not this
  // session's work) and every changed tracked file.
  let newest = git('branch --show-current') === 'main' ? 0 : Number(git('log -1 --format=%ct')) * 1000;
  for (const line of git('status --porcelain --untracked-files=no').split('\n').filter(Boolean)) {
    const file = join(top, line.slice(3).replace(/^.* -> /, '').replace(/^"|"$/g, ''));
    if (existsSync(file)) newest = Math.max(newest, statSync(file).mtimeMs);
  }
  if (newest > nowTime + 1000) {
    process.stdout.write(
      JSON.stringify({
        decision: 'block',
        reason: `Update your lane in ${nowPath.replace(/\\/g, '/')} (what is done, the exact next step, worktree, branch, PR) so another account can continue, then finish.`,
      }),
    );
  }
} catch {
  // Not in git or git failed: nothing to check.
}
