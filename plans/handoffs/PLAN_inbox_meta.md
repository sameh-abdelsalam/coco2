# PLAN: unified inbox + order from chat (Meta Tech Provider)

Owner agreed the design 2026-12-05. Lane: NOW.md "Intro site edits + Meta business verification".

## Design (agreed)
- Dashboard page «الرسائل»: WhatsApp, Messenger, Instagram chats in one list, channel mark per chat, open and reply.
- «ربط» per channel in «الرسائل» tab «القنوات» (owner 2026-12-05), via the CoCo Orders Meta app (Embedded Signup for WhatsApp).
- In a chat, «إنشاء طلب»: AI reads the chat (name, phone, address, governorate, products, quantities) and fills the order create form; merchant reviews and saves. Never saved without the merchant; order goes through the server order engine.

## Units
- [x] M01 Meta business portfolio CoCo Orders (994923433300288), legal name العرفة للتوريدات العمومية, page attached, email confirmed.
- [x] M02 Domain cocoorders.com verified 2026-12-05.
- [x] M03 Business verification: verified 2026-12-05.
- [x] M04 Developer account + app CoCo Orders (id 1806502307135730, Business, WhatsApp use case, portfolio linked), registered as Tech Provider (irreversible) 2026-12-05. Messenger + Instagram use cases still to add.
- [x] M05 Backend design: `docs/17_META_CHANNELS.md` (2026-12-05), waits owner OK on AI provider + server env.
- [ ] M06 Inbox. Live: #57, #59, #60, #61, #63, #65 merged. Left: real WhatsApp connect test, images, delivered/read, link to one chat. Keys and where they live: docs/17 "Keys and settings".
- [ ] M07 «إنشاء طلب» with AI extraction into the order form. Needs owner: AI provider + key.
- [ ] M08 App review for all features at once (owner 2026-12-05): whatsapp_business_management, whatsapp_business_messaging, business_management, pages_show_list, pages_messaging, pages_manage_metadata, instagram_basic, instagram_manage_messages, catalog_management, ads_read; each needs a screencast of it working, so a minimal working flow per permission first. Features after approval, one by one: cart reminder, confirm buttons, shipment updates, campaigns, catalog sync, click-to-WhatsApp ads tracking, AI auto-reply, review message.

## Progress log
- 2026-12-05: design agreed; M01 done.
- 2026-12-05: M02 done. Security center says verification not needed yet; it opens once the app (M04) asks for it, so M03 after M04.
- 2026-12-05: M04 done. M03 started (Egypt, private company, legal + trade name CoCo Orders, address, phone, website); stopped at reCAPTCHA: owner solves it, then Meta sends a code to the phone/email, then upload CR.
- 2026-12-05: owner: apply for all features in one review, build them one by one after approval.
- 2026-12-05: #53 merged (site spelling). M03 submitted; Meta was still processing at submit time.
- 2026-12-05: app use cases added: WhatsApp, Messenger, Instagram messaging, Catalog API, ad performance (Marketing API). Basic settings: privacy /privacy, terms /terms, contact info@, category business and pages. Left: app icon 1024x1024, data deletion URL.
- 2026-12-05: PR #54 /data-deletion page opened. Icon made (Downloads/coco-icon-1024.png); Meta upload failed twice from automation, owner uploads.
- 2026-12-05: icon + data deletion URL saved in Meta (built-in browser; Chrome upload broke). nginx /data-deletion added on server; PR #55 for the repo side.
- 2026-12-05: #55 merged. Meta app 0 required actions. M05 design written (docs/17_META_CHANNELS.md, uncommitted on main). Next: owner OK, then M06 step 1 (migration + metachannels) on a branch.
- 2026-12-05: M03 refused: legal name not found on website. PR #56 adds it to served HTML. Then resubmit.
- 2026-12-05: #56 merged; M03 resubmitted (domain method, CR), about 1 working day.
- 2026-12-05: permissions set Ready for testing: Messenger (pages_messaging, pages_manage_metadata, pages_show_list, Human Agent, Business Asset User Profile Access), Instagram (instagram_basic, instagram_manage_messages), WhatsApp (management, messaging, manage_events), catalog_management, ads_management, business_management. Left on Meta: webhook URL (needs code live), App Review submit (screencasts). Code: branch feat/meta-channels-backend, migration 0059 written (uncommitted).
- 2026-12-05: #57 merged + deployed; webhook live (wrong token 403, unsigned POST 401). META_APP_SECRET + META_VERIFY_TOKEN set on server by owner via `tools/set-meta-secret.ps1` (first run left , fixed with sed, services restarted). Show token: `powershell -ExecutionPolicy Bypass -File D:koko	oolsset-meta-secret.ps1 -ShowToken`.
- 2026-12-05: Next exact step: Meta app > Use cases > Messenger > Webhooks: Callback URL https://cocoorders.com/api/v1/webhooks/meta, owner pastes verify token (Claude never types it), Verify and save, subscribe messages + messaging_echoes; same in WhatsApp > Configuration (field messages). Then M06 step 2 code. `/code-review` not run on #57.
- 2026-12-05: Meta webhooks configured and verified (4 GET 200): Page (messages, message_echoes), Instagram (messages), WhatsApp Business Account (messages), Catalog (URL only). Dashboard test POST signed, 200, stored + processed in meta_inbound (id 1, no error). Note: Meta sends only test webhooks until the app is published. Next: M06 step 2 code.
- 2026-12-05: M06 step 2 written: connect flow, inbox API, sender, dashboard page. Owner: channels live inside «الرسائل» (tab القنوات), not in Settings. Go tests (state, window, send ok, token revoked) + dashboard tsc, vitest 62, build pass.
- 2026-12-05: #59 merged (inbox); PR #60 open (server load: last_text, 7-day cleanup, per-chat events). Business verified. Meta configs: pages 1465776461776223, WhatsApp 1171542735241468; redirect saved; server META_APP_ID/CONFIG_* set.
- 2026-12-05: #61 merged: WhatsApp via CoCo system token (merchant token ends in 60 days), Messenger/IG contact names from Graph once, fix blank page on opening a chat (effect returned scrollTo's Promise). System user cocoplatform (61596860386570) made; META_SYSTEM_USER_ID + META_SYSTEM_TOKEN set and checked. #63 merged: scripts work on PowerShell 5.1. Next: real WhatsApp connect test.
- 2026-12-05: owner: message templates postponed (still deciding). Order: real test, App Review screencasts, then images.
- 2026-12-05: #65 coexistence merged (smb_message_echoes subscribed in Meta), #60 merged after merging main in. CoCo FB page: WhatsApp 01035036657 linked as primary, action button on, number shown in About. Next: owner connects that number from «القنوات» (coexistence).
