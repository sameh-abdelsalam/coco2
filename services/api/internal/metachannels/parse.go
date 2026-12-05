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
	fromBusiness      bool // an echo of a reply sent from the page or account itself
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
				})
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
