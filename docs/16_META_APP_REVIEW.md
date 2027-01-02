# 16. Meta App Review: reviewer notes and screencasts

App "CoCo Orders" (id 1806502307135730, category Business). Paste the English parts as written into
App Review. Test account: `<reviewer email>` / `<password>` on https://dashboard.cocoorders.com, store
`<test store>` (filled at P5; the owner types the password, never in git).

## Meta app state (checked 2026-12-08)
- Settings > Basic: App domains `cocoorders.com` (set 2026-12-08), privacy `/privacy`, terms `/terms`,
  data deletion instructions `/data-deletion` (all answer 200). Changing settings by API is off for this app.
- Business verification: CoCo Orders (id in `.access/IDS.md`) verified. Required actions: 0.
- App Review draft (2026-12-09, owner: WhatsApp first, the rest later): whatsapp_business_messaging, whatsapp_business_management, business_management, public_profile (manage_events taken out 2026-12-09 by the owner: its video needs a real Click-to-WhatsApp ad); the other 16 (manage_events included) are out of the draft only, still on the app, for a later submission. Not submitted; app unpublished. Tech Provider onboarding: business verification approved, app review step open.
- manage_events: events dataset created on CoCo's WABA 2026-12-09 (API use for the permission).
- Webhooks: page `messages, message_echoes, feed, message_deliveries, message_reads` (last two added
  2026-12-08; `messaging_postbacks` still to tick in the app, the code asks for it since 2026-12-30); instagram `messages, messaging_seen, comments`; whatsapp_business_account `messages,
  smb_message_echoes, history, smb_app_state_sync, account_update` (last three added 2026-12-09); catalog. Callback `https://cocoorders.com/api/v1/webhooks/meta`.

## General note for the reviewer (paste once)
CoCo Orders is an order-management platform for small online stores in Egypt. A store owner signs in
to the CoCo dashboard and connects their own Facebook Page, Instagram account, WhatsApp Business
number, ad account and catalog through Facebook Login for Business / WhatsApp Embedded Signup. CoCo
never creates, edits or pauses ads. The dashboard is in Arabic; each step below names the button text
in Arabic with its English meaning.
Sign in: https://dashboard.cocoorders.com with the test account above.

## WhatsApp submission: usage text (paste per permission)

whatsapp_business_messaging: CoCo Orders sends and receives WhatsApp messages on behalf of each store
that connects its own WhatsApp Business number. When a customer places an order, CoCo sends the store's
approved order-confirmation template; the customer taps Confirm or Cancel and the order updates. Store
staff read and answer customer chats from the CoCo dashboard (Messages), and shipping updates are sent
as templates. Customers who reach the store with a WhatsApp username (no phone number) are answered by
their business-scoped user id.

whatsapp_business_management: Stores connect their number with WhatsApp Embedded Signup from the CoCo
dashboard (Channels > WhatsApp > Connect WhatsApp number), including numbers that stay on the WhatsApp
Business app (coexistence; contacts and chat history are synced once). CoCo reads the account's numbers,
creates CoCo's fixed order message templates on the store's account (merchants cannot write their own),
shows their review status (Order confirmation > Templates), and subscribes the account
to webhooks.

whatsapp_business_manage_events (later submission): When an order comes from a chat opened by a Click-to-WhatsApp ad, CoCo
sends a Purchase event for that chat (ctwa_clid) to the store's dataset, so the store sees which ads
bring orders and Meta can optimize delivery.

business_management: Needed during Embedded Signup to access the WhatsApp Business account the store
shares with CoCo and to add CoCo's system user to it, so messages and templates keep working after
the store signs out.

public_profile: The name of the person who signs in with Facebook Login for Business to connect their
store's assets.

## WhatsApp videos (owner records; dashboard in Arabic, English captions)
1. Messaging: dashboard > «الرسائل» (Messages): open a chat, type a reply, press «إرسال» (Send); the phone
   (WhatsApp app or web) shows the message arriving. Then place a test order on the store: the
   confirmation template arrives on the phone, tap a button, the order status changes in the dashboard.
2. Templates: «الإعدادات» (Settings) > «قوالب التأكيد والدفع» (Templates):
   each fixed message with its Meta review state; then WhatsApp Manager > Message templates
   shows the same templates approved. No custom templates (owner 2026-12-17: next update).
3. Connect: «الإعدادات» > «رقم واتساب» > «ربط رقم واتساب»: Embedded Signup, choose number, back in CoCo the number is listed.
4. Events (later submission, needs a live Click-to-WhatsApp ad): an order from a Click-to-WhatsApp ad chat, then Events Manager > the dataset shows the Purchase.

## Per permission (one screencast each, 1-2 minutes, English captions)

| Permission | Steps the reviewer follows | Film |
|---|---|---|
| whatsapp_business_management, whatsapp_business_messaging | Menu «الإعدادات» (Settings) > «رقم واتساب» (WhatsApp number) > «ربط رقم واتساب» (Connect WhatsApp) > Embedded Signup > pick number. The same page shows the confirm template's review state. Send a test order from the store; the customer receives the confirmation template and taps a button; the order status changes. Reply from «الرسائل»; delivered/read ticks show. | connect, template state, message received, button tap, order status, reply with ticks |
| whatsapp_business_manage_events | Order from a chat that came from a Click-to-WhatsApp ad: when it is placed, a Purchase event is sent for that chat. Show «الأحداث والتتبع» (Events) list with the sent event. | order, event row |
| pages_show_list, pages_manage_metadata, pages_messaging, pages_read_engagement, public_profile | «الإعدادات» > «فيسبوك وإنستجرام» > «ربط فيسبوك وإنستجرام» (Connect Facebook and Instagram) > choose the Page. A Messenger message to the Page appears in «الرسائل» with the sender's name; reply from CoCo; it arrives in Messenger. | connect, page chosen, message in, reply out |
| Business Asset User Profile Access | Same chat: customer's name and picture next to the conversation. | name and picture |
| Human Agent | Reply to a Messenger/Instagram customer more than 24 hours (under 7 days) after their last message: the reply is sent by a person in the dashboard. | old chat, reply sent |
| instagram_basic, instagram_manage_messages | Instagram DM to the connected account appears in «الرسائل»; reply from CoCo. | message in, reply out |
| pages_read_user_content, pages_manage_engagement, instagram_manage_comments | «الإعدادات» (Settings) > «الرد على التعليقات» (Comment replies): words, public reply, private message; save. Comment on a Page / Instagram post with a word: the public reply and the private message are sent. | rule saved, comment, replies |
| ads_read, business_management | «الإعدادات» (Settings) > «منصات الإعلانات» (ad platforms) > Meta > connect ad account and pixel. «أداء الإعلانات» (Ad performance): spend per campaign read from Meta beside delivered orders. | connect, report |
| ads_management | «الجماهير والكتالوج» (Audiences and catalog) > turn on an audience (e.g. delivered customers): it is created/updated in the ad account. | switch, audience in Ads Manager |
| catalog_management | Same page > choose a catalog > products sync; show them in Commerce Manager. | choose, synced products |
| Marketing API Access Tier | Standard access follows real calls from the reports and audiences above. | none |

## Order of filming
1. Sign in. 2. Connect Facebook/Instagram. 3. Messenger and Instagram chats, Human Agent. 4. Comment
rule. 5. WhatsApp Embedded Signup, confirmation template, order confirmation, reply. 6. Ads connect,
report, audiences, catalog. 7. WhatsApp ad order event.
