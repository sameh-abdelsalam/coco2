# Changelog

What changed on the live platform, newest first. Every merge into `main` is deployed, so each line is
a release. Numbers are pull requests on `sameh-abdelsalam/coco2`. Work before the move to `coco2`
(2026-11-24 to 2026-12-02, pull requests #1 to #158 on the old repository) is in `git log`.

## 2026-12-03

- Docs: handoff state, `PROJECT_MAP.md`, koko Pay README (#29).
- Emails say what they are for (sign-up or password reset); a new password signs out every browser (#28).
- Settings: personal data tab with email and password change (#27).
- No loading on navigation: pages preload, last-seen data shows at once (#26).
- koko Pay: a read receipt is saved before sending and never dropped by the log limit (#25).
- Server hardening: CSP and Permissions-Policy headers, off-server backup on Cloudflare R2 with a
  weekly restore test from it (#24).
- Dashboard speed: each page loads on demand; first file 1.5 MB to 546 KB (#23).
- Security: dependency fixes; CI checks Go and npm vulnerabilities (#22).
- Form layout: each question with its field under it (#21).
- Smooth dashboard: no jumps while the font loads, blocks fade in, removed rows fade out, cards grow
  smoothly (#19, #20).
- Font Thmanyah Sans everywhere; tatweel once per word near its end; side menu bold (#17, #18).
- koko Pay tied to each store: setup saved on the server, transfers followed until matched, phone
  health on the dashboard (#16).
- Intro site review: sales button opens WhatsApp, section links stop below the header (#15).

## 2026-12-02

- Production quality pass, batches 01 to 08: API core, sign-in and permissions (#3); orders engine,
  transfers, prepay (#8); the rest of the API, store backend, Koko Done, indexes (#9); store frontend
  (#10, #11); the whole dashboard (#12); API contracts match the routes (#13); Prettier for every
  frontend app (#14).
- The platform name and logo are always «CoCo Orders» (#7).
- Code email in the platform font and the dashboard's tone (#6); payment page font (#5); font and
  tatweel rule first version (#4).
- Handoff system, automatic formatting, review before merge (#2).
- Payment rules per method: per-method prepay, transfer confirm flow (#1).
