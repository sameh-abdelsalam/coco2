# ADR-010: Deploy only through merged pull requests

- **Status:** in force (owner, 2026-11-27; repository `sameh-abdelsalam/coco2` since 2026-12-02).
- **Decision:** merging a pull request into `main` is the only normal way to release. CI
  (`.github/workflows/ci.yml`) must pass; then `.github/workflows/deploy.yml` builds everything, refuses
  a commit that did not come from a merged pull request, uploads under one server lock, keeps the
  previous release as `.old`, and puts it back by itself if the new API does not answer `/healthz`.
  `.githooks/pre-push` refuses a direct push to `main`. Koko Done is deployed by hand
  (`deploy/deploy-koko-done.sh`) so a routine release never restarts the linked WhatsApp numbers.
- **Why:** every live change is reviewed, tested and traceable to one pull request, and a bad release
  rolls back without a person on the server.
- **Cost:** even a one-line fix waits for CI; GitHub Actions minutes are spent per push, so changes
  are batched.
