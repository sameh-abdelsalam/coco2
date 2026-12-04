# OpenCode on koko: how to use it

The project folder is `D:/koko` (always on `main`, the latest live version). Every task works in its
own copy (git worktree) named in its lane in `D:/koko/NOW.md`; there are no other fixed folders.
The settings for OpenCode are `D:/koko/opencode.json` (it reads `CLAUDE.md` and `NOW.md`, never
pushes, commits or merges without asking).

To run the next step by hand (for example when no Claude account is free), in PowerShell, go to the
folder written in the lane you want ("Where:") and run:

    opencode.cmd run "Read D:/koko/NOW.md, take the lane for this folder, do its Next step exactly, then update that lane (Done, Next) and stop."

Then tell the next Claude session "كمل" so it checks the result, commits it and updates `NOW.md`.

As Claude's helpers (owner, 2026-12-04): Claude sends read-only jobs, best models first
(`opencode-go/gpt-6-luna`, `opencode-go/deepseek-v4-pro`, `opencode-go/glm-5.4`):

    opencode.cmd run --agent plan -m opencode-go/gpt-6-luna "READ ONLY: <task>. Report only findings with path:line."

In PowerShell background jobs use the full path `C:/Users/Hp/AppData/Roaming/npm/node_modules/opencode-ai/bin/opencode.exe`.
Claude checks every finding in the code before acting. Simple code tasks (frontend, copy, small fixes):
`--agent build` with exact files and rules; Claude reviews the diff and runs the checks. Helpers never commit.
Go limit used up: free models (`opencode.cmd models | Select-String free`) with strict narrow jobs
(one file per job, exact output format, path:line for every claim). All out: Claude does it.

Notes: on Windows use `opencode.cmd` (PowerShell blocks `opencode`). Keep Extra Usage off on
opencode.ai so the plan never charges your balance.
