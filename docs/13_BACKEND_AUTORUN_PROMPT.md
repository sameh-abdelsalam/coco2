# Prompt: run the backend build on its own

> **History (finished).** Used once on 2026-11-25 with `12_BACKEND_BUILD_PROMPT.md`. Do not run it
> again (it ends by shutting the computer down).

Paste this together with `docs/12_BACKEND_BUILD_PROMPT.md` (or after it) to the model that builds the
backend.

---

Build the koko backend by following `docs/12_BACKEND_BUILD_PROMPT.md`, with these changes to how you work:

1. **Work without asking me.** Go through phases 0 to 9 one after another and make the reasonable
   choice yourself whenever something is open. Write every choice you made in the log (point 2) with
   the reason, so I can review it later. All other rules in that file and in `CLAUDE.md` still apply.

2. **Document as you go, so the work can continue if you stop.** Keep `docs/BACKEND_PROGRESS_LOG.md`
   and update it after every finished step (not only at the end of a phase):
   - the phase and step you are on, and what is done in it;
   - the files you created or changed;
   - the checks you ran (`go vet`, `go test`) and their result;
   - the decisions you made without me, with the reason;
   - the exact next step.
   If your limit or the session ends, the next session (you or another model) reads this log first and
   continues from "Next step" without asking me. When you start, read the log; if it exists, continue
   from it instead of starting over.

3. **Never touch the server.** Phase 10 (deploy, backups, monitoring) needs my approval: do not run it.
   Write in the log that it is waiting for me.

4. **When you finish** (phases 0 to 9 done, or you cannot go on):
   - make sure every file is saved to disk and nothing is left half written;
   - run `go vet ./...` and `go test ./...` in `services/api` one last time and record the result;
   - write a final summary at the top of `docs/BACKEND_PROGRESS_LOG.md` in simple Arabic: what was
     built, what was tested and passed, what failed or is not done, and what waits for me;
   - update `docs/07_CURRENT_STATE.md` with what is really implemented;
   - then shut the computer down with: `shutdown /s /t 120`
     (120 seconds so I can still cancel it with `shutdown /a` if I am at the computer).
