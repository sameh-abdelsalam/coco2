// SessionStart hook: tells every new (or compacted) session how to use the project skills,
// so they run automatically instead of waiting to be remembered.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

let source = 'startup';
try {
  source = JSON.parse(readFileSync(0, 'utf8') || '{}').source ?? 'startup';
} catch {
  // No or invalid input: treat as a normal start.
}

const lines = [
  'koko project skills (use them automatically, without being asked):',
  '- Any code change: follow the `code-craft` skill (read CLAUDE.md and docs/07_CURRENT_STATE.md first, reuse shared pieces, typecheck before done, update docs).',
  '- Before searching for where something lives: run `python tools/graphify.py query "<question>"` (or `explain "<name>"`) from D:/koko and read only the files it names. The map refreshes itself after each turn.',
  '- Writing a spec, proposal or decision document with the owner: use the `doc-coauthoring` skill.',
  '- When the session gets long or the owner pauses work: offer the `handoff` skill (or `handoffplan` for a phased plan).',
  '- instinct only reads the GitHub repo; the owner pastes its prompts here. Check open pull requests and their checks with `gh pr list -R sameh-abdelsalam/koko` and tell the owner what is waiting (docs/12_AI_COLLABORATION.md).',
  '- Reply to the owner in Arabic.',
];

// Resume system (owner, 2026-11-28): every plan in progress shows its last progress line, so a
// new or compacted session continues exactly where the work stopped (for example after a limit).
try {
  const dir = join(process.cwd(), 'plans', 'handoffs');
  for (const name of readdirSync(dir).filter((n) => n.startsWith('PLAN_') && n.endsWith('.md'))) {
    const text = readFileSync(join(dir, name), 'utf8');
    if (!/Status:\*\*\s*In progress/i.test(text)) continue;
    const log = text.split(/^## Progress log.*$/m)[1];
    const entries = log ? log.split(/\r?\n(?=- )/).map((e) => e.trim()).filter((e) => e.startsWith('- ')) : [];
    const last = entries.length ? entries[entries.length - 1].replace(/\s+/g, ' ') : 'none yet';
    lines.push(`Plan in progress: plans/handoffs/${name}. Last progress: ${last}`);
    lines.push('Continue it without asking the owner; after each finished step add a line to its "Progress log" and commit.');
  }
} catch {
  // No plans folder: nothing to resume.
}

if (source === 'compact') {
  lines.push('This session was just compacted: if the earlier work is not fully captured, run the `handoff` skill now so nothing is lost.');
}

process.stdout.write(
  JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: lines.join('\n') } }),
);
