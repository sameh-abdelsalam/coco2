# Plan: chats like WhatsApp (owner, 2026-12-26)

Worktree `D:/koko-wt-chat`, branch `feat/chat-whatsapp`. Asked: a press on a chat opens it in a window of its own;
voice notes, pictures and videos both ways; a write box and send button like WhatsApp; product details as ready text.

- [x] 1. Server: migration `0131_chat_media` (media columns on `messages`, `chat_media_due` queue); incoming media of
  WhatsApp (media id), Messenger and Instagram (link) downloaded by the worker into R2 (16 MB, checked by content);
  `POST /conversations/{id}/media` takes a picture (5 MB), video (mp4, 16 MB) or voice; Chrome's webm voice is
  rewritten to ogg so WhatsApp takes it as a voice note; sending by link on the three channels.
- [x] 2. Dashboard: the chat in a window (whole screen on a phone), day separators, ticks, voice player, pictures and
  videos in the bubble, write box that grows, attach, record, send; product picker that fills the box with its details.
- [x] 3. Server header: `microphone=(self)` for the dashboard only (nginx, backup first).

## Progress log
- 2026-12-26: plan written, code read.
- 2026-12-26: stage 1 written with tests (`media.go`, `oggopus.go`, `0131_chat_media`), not run yet: CI runs it with stage 2.
- 2026-12-26: stage 2 written (`ChatWindow`, `ChatBubble`, `ChatComposer`, `VoicePlayer`, `lib/voice.ts`, `lib/product-message.ts`), docs written, header in `deploy/server-setup.sh`. Next: CI, review, then stage 3 on the server.
- 2026-12-26: draft PR 263. First CI: server tests pass, one unused import. `/code-review`: 9 findings, all fixed (failed voice kept, one recording at a time, a file's name is not the customer's words, echo copy swept, text leaves the box at once, link never cut, product button by permission, sweep runs until done).
- 2026-12-26: stage 3 done on the server (`microphone=(self)` on `dashboard.*` only, checked from outside). PR 262 merged in. Next: CI, merge, live check, try on staging with a recorded voice.
