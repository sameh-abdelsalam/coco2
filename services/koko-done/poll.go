package main

import (
	"bytes"
	"context"
	"log"
	"strconv"
	"sync"
	"time"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
)

// A poll lets the customer answer the order confirmation with one tap instead of typing a number.
// The API asks for it with the message (sendJob.Poll); after the text we send the poll, and a vote
// comes back as an ordinary customer message "1", "2" or "3" (the option's position), so the API
// reads it exactly like a typed reply.

type pollSpec struct {
	Question string   `json:"question"`
	Options  []string `json:"options"`
}

// defaultPollOptions are the API's confirmation answers (orders.ReplyPoll). They are used for a vote
// on a poll sent before a restart, whose options are no longer in memory.
var defaultPollOptions = []string{"تأكيد الطلب", "تعديل الطلب", "إلغاء الطلب"}

// pollMemory remembers the options of the polls sent, by message id, for a few days.
type pollMemory struct {
	mu    sync.Mutex
	polls map[string]sentPoll
}

type sentPoll struct {
	options []string
	at      time.Time
}

const pollMemoryTTL = 7 * 24 * time.Hour

func (p *pollMemory) remember(id string, options []string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.polls == nil {
		p.polls = map[string]sentPoll{}
	}
	now := time.Now()
	for k, v := range p.polls {
		if now.Sub(v.at) > pollMemoryTTL {
			delete(p.polls, k)
		}
	}
	p.polls[id] = sentPoll{options: options, at: now}
}

func (p *pollMemory) optionsOf(id string) []string {
	p.mu.Lock()
	defer p.mu.Unlock()
	if sp, ok := p.polls[id]; ok {
		return sp.options
	}
	return defaultPollOptions
}

// choiceOf returns the 1-based position of the voted option, or 0 when it matches none.
func choiceOf(options []string, selected [][]byte) int {
	if len(selected) == 0 {
		return 0 // the customer took the vote back
	}
	for i, h := range whatsmeow.HashPollOptions(options) {
		if bytes.Equal(h, selected[0]) {
			return i + 1
		}
	}
	return 0
}

// onPollVote turns a customer's vote on our poll into the reply "1", "2" or "3".
func (m *manager) onPollVote(s *session, e *events.Message) {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	vote, err := s.client.DecryptPollVote(ctx, e)
	if err != nil {
		// Not one of our polls, or its key is unknown. Logged without the vote or the number.
		log.Printf("tenant %s: poll vote not read: %v", s.tenant, err)
		return
	}
	pollID := e.Message.GetPollUpdateMessage().GetPollCreationMessageKey().GetID()
	choice := choiceOf(m.polls.optionsOf(pollID), vote.GetSelectedOptions())
	if choice == 0 {
		return
	}
	info := e.Info
	m.pub.publish(Event{
		Type: "message", Tenant: s.tenant, Phone: m.phoneOf(s, info), Text: strconv.Itoa(choice),
		MsgID: info.ID, ReplyTo: pollID,
	})
	_ = s.client.MarkRead(ctx, []types.MessageID{info.ID}, time.Now(), info.Chat, info.Sender)
}

// keepPollSecret saves the poll's key under the customer's phone and hidden (LID) addresses and
// ours. WhatsApp may send the vote from the customer's LID while the poll went to their phone
// number; whatsmeow saves the key only under the address it sent to, so without this the vote
// cannot be read.
func keepPollSecret(ctx context.Context, cli *whatsmeow.Client, to types.JID, id types.MessageID, secret []byte) {
	if len(secret) == 0 {
		return
	}
	chats := []types.JID{to.ToNonAD()}
	if lid, err := cli.Store.LIDs.GetLIDForPN(ctx, to); err == nil && !lid.IsEmpty() {
		chats = append(chats, lid.ToNonAD())
	}
	senders := []types.JID{cli.Store.GetJID().ToNonAD()}
	if own := cli.Store.GetLID(); !own.IsEmpty() {
		senders = append(senders, own.ToNonAD())
	}
	for _, chat := range chats {
		for _, sender := range senders {
			_ = cli.Store.MsgSecrets.PutMessageSecret(ctx, chat, sender, id, secret)
		}
	}
}
