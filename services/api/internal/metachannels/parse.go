package metachannels

import (
	"encoding/json"
	"strconv"
	"time"
)

// incoming is one customer or echo message taken from a webhook body, the same for every channel.
type incoming struct {
	channelExternalID string // WhatsApp phone number id, Facebook page id or Instagram account id
	contactID         string // wa_id (or the BSUID of a customer who shows no number), PSID or IGSID
	contactName       string
	contactPhone      string
	messageID         string
	kind              string // text, image, audio, ...
	text              string
	at                time.Time
	fromBusiness      bool   // an echo of a reply sent from the page or account itself
	ctwaClid          string // WhatsApp: the click id of the click-to-WhatsApp ad that opened the chat
	button            string // WhatsApp: the payload of a template quick-reply button the customer pressed
	fileName          string // a document's name: shown when it came with no words, never read as the customer's words
	media             string // where Meta holds the file: a WhatsApp media id, or a link (Messenger, Instagram)
	history           bool   // WhatsApp: an old chat synced from the Business app (no unread, no bell, no order reply)
}

// waMedia is a file in a WhatsApp message, under the name of its type.
type waMedia struct {
	Image    waFile `json:"image"`
	Video    waFile `json:"video"`
	Audio    waFile `json:"audio"`
	Sticker  waFile `json:"sticker"`
	Document waFile `json:"document"`
}

type waFile struct {
	ID       string `json:"id"`
	Caption  string `json:"caption"`
	Filename string `json:"filename"`
}

// of answers the file of a message of this type.
func (m waMedia) of(kind string) waFile {
	return map[string]waFile{"image": m.Image, "video": m.Video, "audio": m.Audio, "sticker": m.Sticker, "document": m.Document}[kind]
}

// mediaLabels name a message with no words in the chats list and its notification.
var mediaLabels = map[string]string{"image": "صورة", "video": "فيديو", "audio": "رسالة صوتية", "sticker": "ملصق", "document": "ملف"}

// attachmentKinds: Messenger and Instagram name a document "file".
var attachmentKinds = map[string]string{"image": "image", "video": "video", "audio": "audio", "file": "document"}

type webhookBody struct {
	Object string `json:"object"`
	Entry  []struct {
		ID      string `json:"id"`
		Changes []struct {
			Value struct {
				Metadata struct {
					PhoneNumberID string `json:"phone_number_id"`
				} `json:"metadata"`
				Contacts []struct {
					WaID    string `json:"wa_id"`
					UserID  string `json:"user_id"` // BSUID, also when the number is hidden
					Profile struct {
						Name     string `json:"name"`
						Username string `json:"username"`
					} `json:"profile"`
				} `json:"contacts"`
				Messages []struct {
					ID         string `json:"id"`
					From       string `json:"from"` // omitted when the customer shows only a username
					FromUserID string `json:"from_user_id"`
					Timestamp  string `json:"timestamp"`
					Type       string `json:"type"`
					Text       struct {
						Body string `json:"body"`
					} `json:"text"`
					Button struct {
						Payload string `json:"payload"`
						Text    string `json:"text"`
					} `json:"button"`
					// An interactive reply (a button or list the customer tapped): without it the inbox showed an empty message and a tap never reached the order.
					Interactive struct {
						Type        string `json:"type"`
						ButtonReply struct {
							ID    string `json:"id"`
							Title string `json:"title"`
						} `json:"button_reply"`
						ListReply struct {
							ID    string `json:"id"`
							Title string `json:"title"`
						} `json:"list_reply"`
					} `json:"interactive"`
					waMedia
					Referral struct {
						CtwaClid string `json:"ctwa_clid"`
					} `json:"referral"`
				} `json:"messages"`
				// smb_message_echoes: what the merchant sent from the WhatsApp Business app (coexistence).
				Echoes []struct {
					ID        string `json:"id"`
					To        string `json:"to"`
					ToUserID  string `json:"to_user_id"`
					Timestamp string `json:"timestamp"`
					Type      string `json:"type"`
					Text      struct {
						Body string `json:"body"`
					} `json:"text"`
					waMedia
				} `json:"message_echoes"`
				// history: the last 6 months of chats from the WhatsApp Business app, in chunks (coexistence).
				History []struct {
					Threads []struct {
						ID      string `json:"id"` // the customer's number, may be omitted
						Context struct {
							UserID string `json:"user_id"`
						} `json:"context"`
						Messages []struct {
							From       string `json:"from"`
							FromUserID string `json:"from_user_id"` // set only when the customer sent it
							ID         string `json:"id"`
							Timestamp  string `json:"timestamp"`
							Type       string `json:"type"`
							Text       struct {
								Body string `json:"body"`
							} `json:"text"`
						} `json:"messages"`
					} `json:"threads"`
				} `json:"history"`
				// smb_app_state_sync: the contacts saved in the WhatsApp Business app.
				StateSync []struct {
					Type    string `json:"type"`
					Action  string `json:"action"` // add, remove
					Contact struct {
						FullName    string `json:"full_name"`
						PhoneNumber string `json:"phone_number"` // digits, country code first
					} `json:"contact"`
				} `json:"state_sync"`
				// account_update: PARTNER_REMOVED / ACCOUNT_OFFBOARDED when the number leaves CoCo.
				Event    string `json:"event"`
				WabaInfo struct {
					WabaID string `json:"waba_id"`
				} `json:"waba_info"`
				Statuses []struct {
					ID     string    `json:"id"`
					Status string    `json:"status"` // sent, delivered, read, failed
					Errors []waError `json:"errors"`
				} `json:"statuses"`
			} `json:"value"`
		} `json:"changes"`
		Messaging []struct {
			Sender    struct{ ID string } `json:"sender"`
			Recipient struct{ ID string } `json:"recipient"`
			Timestamp int64               `json:"timestamp"`
			Message   *struct {
				Mid        string `json:"mid"`
				Text       string `json:"text"`
				IsEcho     bool   `json:"is_echo"`
				QuickReply struct {
					Payload string `json:"payload"`
				} `json:"quick_reply"`
				Attachments []struct {
					Type    string `json:"type"`
					Payload struct {
						URL string `json:"url"`
					} `json:"payload"`
				} `json:"attachments"`
			} `json:"message"`
			Postback *struct {
				Mid     string `json:"mid"`
				Title   string `json:"title"`
				Payload string `json:"payload"`
			} `json:"postback"`
			Delivery *struct {
				Watermark int64 `json:"watermark"`
			} `json:"delivery"`
			Read *struct {
				Watermark int64  `json:"watermark"` // Messenger
				Mid       string `json:"mid"`       // Instagram names the last message seen
			} `json:"read"`
		} `json:"messaging"`
	} `json:"entry"`
}

// parseWebhook turns a raw body into messages. Status updates, reads and other events give none.
func parseWebhook(raw []byte) ([]incoming, error) {
	var b webhookBody
	if err := json.Unmarshal(raw, &b); err != nil {
		return nil, err
	}
	var out []incoming
	for _, e := range b.Entry {
		for _, c := range e.Changes { // WhatsApp Cloud API
			v := c.Value
			names := map[string]string{}
			for _, ct := range v.Contacts {
				n := ct.Profile.Name
				if n == "" && ct.Profile.Username != "" {
					n = "@" + ct.Profile.Username
				}
				names[ct.WaID], names[ct.UserID] = n, n
			}
			for _, m := range v.Messages {
				out = append(out, incoming{
					channelExternalID: v.Metadata.PhoneNumberID, contactID: firstOf(m.From, m.FromUserID), contactName: names[firstOf(m.From, m.FromUserID)],
					contactPhone: m.From, messageID: m.ID, kind: m.Type, text: m.Text.Body, at: unixString(m.Timestamp),
					ctwaClid: m.Referral.CtwaClid, button: m.Button.Payload,
				})
				last := &out[len(out)-1]
				switch m.Type {
				case "button":
					last.text = m.Button.Text
				case "interactive":
					last.button = firstOf(m.Interactive.ButtonReply.ID, m.Interactive.ListReply.ID)
					last.text = firstOf(m.Interactive.ButtonReply.Title, m.Interactive.ListReply.Title)
				case "image", "video", "audio", "sticker", "document":
					f := m.of(m.Type)
					last.media, last.text, last.fileName = f.ID, f.Caption, f.Filename
				}
			}
			for _, h := range v.History {
				for _, t := range h.Threads {
					for _, m := range t.Messages {
						contact := firstOf(t.ID, t.Context.UserID)
						if contact == "" || m.ID == "" {
							continue
						}
						out = append(out, incoming{
							channelExternalID: v.Metadata.PhoneNumberID, contactID: contact, contactPhone: t.ID, messageID: m.ID,
							kind: m.Type, text: m.Text.Body, at: unixString(m.Timestamp), history: true,
							fromBusiness: m.FromUserID == "" && (m.From == "" || m.From != t.ID),
						})
					}
				}
			}
			for _, m := range v.Echoes {
				f := m.of(m.Type)
				out = append(out, incoming{
					channelExternalID: v.Metadata.PhoneNumberID, contactID: firstOf(m.To, m.ToUserID), contactPhone: m.To,
					messageID: m.ID, kind: m.Type, text: firstOf(m.Text.Body, f.Caption), fileName: f.Filename, media: f.ID, at: unixString(m.Timestamp), fromBusiness: true,
				})
			}
		}
		for _, m := range e.Messaging { // Messenger and Instagram
			if m.Message == nil && m.Postback != nil && m.Postback.Mid != "" {
				// A button tap arrives as a postback, not a message: it is the customer's answer.
				out = append(out, incoming{channelExternalID: e.ID, messageID: m.Postback.Mid, kind: "button",
					text: m.Postback.Title, button: m.Postback.Payload, at: time.UnixMilli(m.Timestamp), contactID: m.Sender.ID})
				continue
			}
			if m.Message == nil || m.Message.Mid == "" {
				continue
			}
			in := incoming{channelExternalID: e.ID, messageID: m.Message.Mid, kind: "text", text: m.Message.Text,
				at: time.UnixMilli(m.Timestamp), fromBusiness: m.Message.IsEcho, contactID: m.Sender.ID}
			if m.Message.IsEcho {
				in.contactID = m.Recipient.ID
			}
			in.button = m.Message.QuickReply.Payload
			// Several pictures sent together come as one message: each is shown as its own.
			for i, a := range m.Message.Attachments {
				one := in
				switch kind := attachmentKinds[a.Type]; {
				case kind != "":
					one.kind, one.media = kind, a.Payload.URL
				case i > 0:
					continue // the card of a link in the words, and the like
				case in.text == "":
					one.kind = a.Type
				}
				if i > 0 {
					one.messageID, one.text, one.button = in.messageID+":"+strconv.Itoa(i), "", ""
				}
				out = append(out, one)
			}
			if len(m.Message.Attachments) == 0 {
				out = append(out, in)
			}
		}
	}
	return out, nil
}

type waError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

// statusUpdate is Meta's word on messages the store sent: WhatsApp names one message,
// Messenger and Instagram give a time (watermark) up to which every message to that contact counts.
type statusUpdate struct {
	channelExternalID string
	messageID         string    // WhatsApp only
	contactID         string    // Messenger / Instagram only
	upTo              time.Time // Messenger: the watermark
	upToMid           string    // Instagram: up to this message
	status            string    // sent, delivered, read, failed
	errText           string
	fix               string // what the merchant does about a failed one (orders.sendFixes)
}

// parseStatuses reads the delivery and read updates in a webhook body.
func parseStatuses(raw []byte) ([]statusUpdate, error) {
	var b webhookBody
	if err := json.Unmarshal(raw, &b); err != nil {
		return nil, err
	}
	var out []statusUpdate
	for _, e := range b.Entry {
		for _, c := range e.Changes {
			for _, s := range c.Value.Statuses {
				if s.ID == "" || statusRank[s.Status] == 0 {
					continue
				}
				u := statusUpdate{channelExternalID: c.Value.Metadata.PhoneNumberID, messageID: s.ID, status: s.Status}
				if s.Status == "failed" {
					f := metaFailOf(0, "")
					if len(s.Errors) > 0 {
						f = metaFailOf(s.Errors[0].Code, s.Errors[0].Message)
					}
					u.errText, u.fix = f.reason, f.fix
				}
				out = append(out, u)
			}
		}
		for _, m := range e.Messaging {
			if m.Delivery != nil && m.Delivery.Watermark > 0 {
				out = append(out, statusUpdate{channelExternalID: e.ID, contactID: m.Sender.ID, upTo: time.UnixMilli(m.Delivery.Watermark), status: "delivered"})
			}
			if m.Read != nil && (m.Read.Watermark > 0 || m.Read.Mid != "") {
				u := statusUpdate{channelExternalID: e.ID, contactID: m.Sender.ID, upToMid: m.Read.Mid, status: "read"}
				if m.Read.Watermark > 0 {
					u.upTo = time.UnixMilli(m.Read.Watermark)
				}
				out = append(out, u)
			}
		}
	}
	return out, nil
}

// statusRank orders a sent message's states; a webhook that arrives late never moves one back.
// failed outranks sent and delivered but not read (a read message reached the customer).
var statusRank = map[string]int{"sent": 1, "delivered": 2, "failed": 3, "read": 4}

func unixString(s string) time.Time {
	var n int64
	for _, r := range s {
		if r < '0' || r > '9' || n > 1<<62 {
			return time.Now()
		}
		n = n*10 + int64(r-'0')
	}
	if n == 0 {
		return time.Now()
	}
	at := time.Unix(n, 0)
	// A timestamp ahead of now would hold the reply window open into the future; Meta's clock
	// and ours differ by seconds, not hours.
	if at.After(time.Now().Add(5 * time.Minute)) {
		return time.Now()
	}
	return at
}

// appContact is one name the merchant saved on the WhatsApp Business app (smb_app_state_sync).
type appContact struct {
	channelExternalID, phone, name string
	remove                         bool
}

// parseAppData reads the coexistence webhooks that are not messages: saved contacts, and the WABA
// ids that left CoCo (account_update PARTNER_REMOVED or ACCOUNT_OFFBOARDED).
func parseAppData(raw []byte) (contacts []appContact, removed []string, err error) {
	var b webhookBody
	if err := json.Unmarshal(raw, &b); err != nil {
		return nil, nil, err
	}
	for _, e := range b.Entry {
		for _, c := range e.Changes {
			v := c.Value
			for _, s := range v.StateSync {
				if s.Type == "contact" && s.Contact.PhoneNumber != "" {
					contacts = append(contacts, appContact{v.Metadata.PhoneNumberID, s.Contact.PhoneNumber, s.Contact.FullName, s.Action == "remove"})
				}
			}
			if v.Event == "PARTNER_REMOVED" || v.Event == "ACCOUNT_OFFBOARDED" {
				waba := v.WabaInfo.WabaID // ACCOUNT_OFFBOARDED names it only as the entry id
				if waba == "" {
					waba = e.ID
				}
				if waba != "" { // an unnamed account must never match every channel with no WABA
					removed = append(removed, waba)
				}
			}
		}
	}
	return contacts, removed, nil
}

func firstOf(a, b string) string {
	if a != "" {
		return a
	}
	return b
}

// waRecipientKey: a WhatsApp number goes in "to"; a business-scoped user id (a customer who shows only
// a username, like EG.1234) goes in "recipient".
func waRecipientKey(id string) string {
	for _, r := range id {
		if r < '0' || r > '9' {
			return "recipient"
		}
	}
	return "to"
}
