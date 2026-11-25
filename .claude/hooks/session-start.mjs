// SessionStart hook: tells every new (or compacted) session how to use the project skills,
// so they run automatically instead of waiting to be remembered.
import { readFileSync } from 'node:fs';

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
  '- instinct works through GitHub (sameh-abdelsalam/koko): run `gh pr list -R sameh-abdelsalam/koko` and `gh issue view 1 -R sameh-abdelsalam/koko --comments`, review any instinct pull request per docs/12_AI_COLLABORATION.md (you make the final call), and tell the owner what is waiting.',
  '- Reply to the owner in Arabic.',
];

if (source === 'compact') {
  lines.push('This session was just compacted: if the earlier work is not fully captured, run the `handoff` skill now so nothing is lost.');
}

process.stdout.write(
  JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: lines.join('\n') } }),
);
