# 16. Meta App Review: reviewer notes and screencasts

App "CoCo Orders" (id 1806502307135730, category Business). Paste the English parts as written into
App Review. Test account: `<reviewer email>` / `<password>` on https://dashboard.cocoorders.com, store
`<test store>` (filled at P5; the owner types the password, never in git).

## Meta app state (checked 2026-12-08)
- Settings > Basic: App domains `cocoorders.com` (set 2026-12-08), privacy `/privacy`, terms `/terms`,
  data deletion instructions `/data-deletion` (all answer 200). Changing settings by API is off for this app.
- Business verification: CoCo Orders (994923433300288) verified. Required actions: 0.
- App Review draft holds the 20 permissions, not submitted; app unpublished.
- Webhooks: page `messages, message_echoes, feed, message_deliveries, message_reads` (last two added
  2026-12-08); instagram `messages, messaging_seen, comments`; whatsapp_business_account `messages,
  smb_message_echoes, history, smb_app_state_sync, account_update` (last three added 2026-12-09); catalog. Callback `https://cocoorders.com/api/v1/webhooks/meta`.

## General note for the reviewer (paste once)
CoCo Orders is an order-management platform for small online stores in Egypt. A store owner signs in
to the CoCo dashboard and connects their own Facebook Page, Instagram account, WhatsApp Business
number, ad account and catalog through Facebook Login for Business / WhatsApp Embedded Signup. CoCo
never creates, edits or pauses ads. The dashboard is in Arabic; each step below names the button text
in Arabic with its English meaning.
Sign in: https://dashboard.cocoorders.com with the test account above.

## Per permission (one screencast each, 1-2 minutes, English captions)

| Permission | Steps the reviewer follows | Film |
|---|---|---|
| whatsapp_business_management, whatsapp_business_messaging | Menu «الرسائل» (Messages) > tab «القنوات» (Channels) > «ربط واتساب» (Connect WhatsApp) > Embedded Signup > pick number. Then «تأكيد الطلبات التلقائي» (Order confirmation) > «الربط المعتمد من Meta»: template review state. Send a test order from the store; the customer receives the confirmation template and taps a button; the order status changes. Reply from «الرسائل»; delivered/read ticks show. | connect, template state, message received, button tap, order status, reply with ticks |
| whatsapp_business_manage_events | Order from a chat that came from a Click-to-WhatsApp ad: when it is placed, a Purchase event is sent for that chat. Show «الأحداث والتتبع» (Events) list with the sent event. | order, event row |
| pages_show_list, pages_manage_metadata, pages_messaging, pages_read_engagement, public_profile | «الرسائل» > «القنوات» > «ربط فيسبوك وإنستجرام» (Connect Facebook and Instagram) > choose the Page. A Messenger message to the Page appears in «الرسائل» with the sender's name; reply from CoCo; it arrives in Messenger. | connect, page chosen, message in, reply out |
| Business Asset User Profile Access | Same chat: customer's name and picture next to the conversation. | name and picture |
| Human Agent | Reply to a Messenger/Instagram customer more than 24 hours (under 7 days) after their last message: the reply is sent by a person in the dashboard. | old chat, reply sent |
| instagram_basic, instagram_manage_messages | Instagram DM to the connected account appears in «الرسائل»; reply from CoCo. | message in, reply out |
| pages_read_user_content, pages_manage_engagement, instagram_manage_comments | «القنوات» > comment auto-answer card: words, public reply, private message; save. Comment on a Page / Instagram post with a word: the public reply and the private message are sent. | rule saved, comment, replies |
| ads_read, business_management | «ربط المنصات» (Ad platforms) > Meta > connect ad account and pixel. «أداء الإعلانات» (Ad performance): spend per campaign read from Meta beside delivered orders. | connect, report |
| ads_management | «الجماهير والكتالوج» (Audiences and catalog) > turn on an audience (e.g. delivered customers): it is created/updated in the ad account. | switch, audience in Ads Manager |
| catalog_management | Same page > choose a catalog > products sync; show them in Commerce Manager. | choose, synced products |
| Marketing API Access Tier | Standard access follows real calls from the reports and audiences above. | none |

## Order of filming
1. Sign in. 2. Connect Facebook/Instagram. 3. Messenger and Instagram chats, Human Agent. 4. Comment
rule. 5. WhatsApp Embedded Signup, confirmation template, order confirmation, reply. 6. Ads connect,
report, audiences, catalog. 7. WhatsApp ad order event.
