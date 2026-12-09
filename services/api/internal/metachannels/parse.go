package metachannels

import (
	"encoding/json"
	"time"
)

// incoming is one customer or echo message taken from a webhook body, the same for every channel.
type incoming struct {
	channelExternalID string // WhatsApp phone number id, Facebook page id or Instagram account id
	contactID         string // wa_id, PSID or IGSID
	contactName       string
	contactPhone      string
	messageID         string
	kind              string // text, image, audio, ...
	text              string
	at                time.Time
	fromBusiness      bool   // an echo of a reply sent from the page or account itself
	ctwaClid          string // WhatsApp: the click id of the click-to-WhatsApp ad that opened the chat
	button            string // WhatsApp: the payload of a template quick-reply button the customer pressed
}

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
					Profile struct {
						Name string `json:"name"`
					} `json:"profile"`
				} `json:"contacts"`
				Messages []struct {
					ID        string `json:"id"`
					From      string `json:"from"`
					Timestamp string `json:"timestamp"`
					Type      string `json:"type"`
					Text      struct {
						Body string `json:"body"`
					} `json:"text"`
					Button struct {
						Payload string `json:"payload"`
						Text    string `json:"text"`
					} `json:"button"`
					Referral struct {
						CtwaClid string `json:"ctwa_clid"`
					} `json:"referral"`
				} `json:"messages"`
				// smb_message_echoes: what the merchant sent from the WhatsApp Business app (coexistence).
				Echoes []struct {
					ID        string `json:"id"`
					To        string `json:"to"`
					Timestamp string `json:"timestamp"`
					Type      string `json:"type"`
					Text      struct {
						Body string `json:"body"`
					} `json:"text"`
				} `json:"message_echoes"`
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
				Mid         string `json:"mid"`
				Text        string `json:"text"`
				IsEcho      bool   `json:"is_echo"`
				Attachments []struct {
					Type string `json:"type"`
				} `json:"attachments"`
			} `json:"message"`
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
				names[ct.WaID] = ct.Profile.Name
			}
			for _, m := range v.Messages {
				out = append(out, incoming{
					channelExternalID: v.Metadata.PhoneNumberID, contactID: m.From, contactName: names[m.From],
					contactPhone: m.From, messageID: m.ID, kind: m.Type, text: m.Text.Body, at: unixString(m.Timestamp),
					ctwaClid: m.Referral.CtwaClid, button: m.Button.Payload,
				})
				if m.Type == "button" {
					out[len(out)-1].text = m.Button.Text
				}
			}
			for _, m := range v.Echoes {
				out = append(out, incoming{
					channelExternalID: v.Metadata.PhoneNumberID, contactID: m.To, contactPhone: m.To,
					messageID: m.ID, kind: m.Type, text: m.Text.Body, at: unixString(m.Timestamp), fromBusiness: true,
				})
			}
		}
		for _, m := range e.Messaging { // Messenger and Instagram
			if m.Message == nil || m.Message.Mid == "" {
				continue
			}
			in := incoming{channelExternalID: e.ID, messageID: m.Message.Mid, kind: "text", text: m.Message.Text,
				at: time.UnixMilli(m.Timestamp), fromBusiness: m.Message.IsEcho, contactID: m.Sender.ID}
			if m.Message.IsEcho {
				in.contactID = m.Recipient.ID
			}
			if in.text == "" && len(m.Message.Attachments) > 0 {
				in.kind = m.Message.Attachments[0].Type
			}
			out = append(out, in)
		}
	}
	return out, nil
}

type waError struct {
	Code int `json:"code"`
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
					u.errText = failText(s.Errors)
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

// failText explains the WhatsApp failures a merchant can act on; the rest get one general line.
func failText(errs []waError) string {
	if len(errs) > 0 {
		switch errs[0].Code {
		case 131047:
			return "مرّ أكثر من 24 ساعة على آخر رسالة من العميل، ولم تصل الرسالة."
		case 131026:
			return "تعذّر توصيل الرسالة لهذا الرقم، قد لا يستخدم واتساب."
		case 131042:
			return "لم تُرسل الرسالة بسبب مشكلة في وسيلة الدفع على حساب واتساب للأعمال."
		case 131048, 131049:
			return "أوقف واتساب الرسالة للحفاظ على جودة الرقم، حاول لاحقًا."
		}
	}
	return "لم تصل الرسالة إلى العميل."
}

func unixString(s string) time.Time {
	var n int64
	for _, r := range s {
		if r < '0' || r > '9' {
			return time.Now()
		}
		n = n*10 + int64(r-'0')
	}
	if n == 0 {
		return time.Now()
	}
	return time.Unix(n, 0)
}
