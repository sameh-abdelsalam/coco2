package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"math/rand/v2"
	"sync"
	"time"
	"unicode/utf8"

	"go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/types"
	"google.golang.org/protobuf/proto"
)

var (
	errQueueFull     = errors.New("send queue is full for this store")
	errNotOnWhatsApp = errors.New("number is not on WhatsApp")
)

type sendJob struct {
	Phone string
	Text  string
	Ref   string
	Poll  *pollSpec `json:"poll"` // optional: sent right after the text
}

// sender sends one store's messages one by one, like a person would:
// a random pause between messages, "typing..." before each one, and a check that the number has WhatsApp.
// Daily limits per number age are decided by the API before it calls us.
type sender struct {
	cfg  config
	s    *session
	pub  *publisher
	poll func(tenant, id string, options []string, chat types.JID) // remembers a sent poll
	jobs chan sendJob
	done chan struct{}
	once sync.Once
}

func newSender(cfg config, s *session, pub *publisher) *sender {
	snd := &sender{cfg: cfg, s: s, pub: pub, jobs: make(chan sendJob, 5000), done: make(chan struct{})}
	go snd.loop()
	return snd
}

func (snd *sender) enqueue(j sendJob) error {
	select {
	case <-snd.done:
		return errNoSession // stopped (unlinked/restarting): never accept what will not be sent
	default:
	}
	select {
	case <-snd.done:
		return errNoSession
	case snd.jobs <- j:
		return nil
	default:
		return errQueueFull
	}
}

func (snd *sender) queued() int { return len(snd.jobs) }

func (snd *sender) stop() { snd.once.Do(func() { close(snd.done) }) }

func (snd *sender) loop() {
	var last time.Time
	for {
		select {
		case <-snd.done:
			return
		case j := <-snd.jobs:
			if wait := snd.gap() - time.Since(last); wait > 0 {
				select {
				case <-time.After(wait):
				case <-snd.done:
					return
				}
			}
			if !snd.waitConnected() {
				return
			}
			id, err := snd.send(j)
			last = time.Now()
			if err != nil {
				snd.pub.publish(Event{Type: "failed", Tenant: snd.s.tenant, Phone: j.Phone, Ref: j.Ref, Error: err.Error()})
				continue
			}
			snd.pub.publish(Event{Type: "sent", Tenant: snd.s.tenant, Phone: j.Phone, Ref: j.Ref, MsgID: id})
		}
	}
}

// waitConnected holds the message while a linked number is reconnecting (whatsmeow reconnects by
// itself), so a short drop never fails it; a number that is no longer linked fails it at once.
// False when the sender stops.
func (snd *sender) waitConnected() bool {
	for snd.s.client.IsLoggedIn() && !snd.s.client.IsConnected() {
		select {
		case <-time.After(5 * time.Second):
		case <-snd.done:
			return false
		}
	}
	return true
}

func (snd *sender) gap() time.Duration {
	lo, hi := snd.cfg.MinGap, snd.cfg.MaxGap
	if hi <= lo {
		return lo
	}
	return lo + time.Duration(rand.Int64N(int64(hi-lo))) // #nosec G404 -- a sending gap, not a secret
}

func (snd *sender) send(j sendJob) (string, error) {
	cli := snd.s.client
	if !cli.IsLoggedIn() {
		return "", errNoSession
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()

	res, err := cli.IsOnWhatsApp(ctx, []string{"+" + j.Phone})
	if err != nil {
		return "", err
	}
	if len(res) == 0 || !res[0].IsIn {
		return "", errNotOnWhatsApp
	}
	to := res[0].JID

	// Typing time grows with the message length (1.5 to 6 seconds).
	typing := 1500*time.Millisecond + time.Duration(utf8.RuneCountInString(j.Text))*35*time.Millisecond
	if typing > 6*time.Second {
		typing = 6 * time.Second
	}
	_ = cli.SendChatPresence(ctx, to, types.ChatPresenceComposing, types.ChatPresenceMediaText)
	time.Sleep(typing)
	_ = cli.SendChatPresence(ctx, to, types.ChatPresencePaused, types.ChatPresenceMediaText)

	resp, err := cli.SendMessage(ctx, to, &waE2E.Message{Conversation: proto.String(j.Text)})
	if err != nil {
		return "", err
	}
	// The answers as a poll. The text no longer lists the numbers, so if the poll fails a short line
	// asking for 1, 2 or 3 goes instead (typed numbers are always read); the send still counts.
	if j.Poll != nil && j.Poll.Question != "" && len(j.Poll.Options) >= 2 {
		time.Sleep(time.Second + time.Duration(rand.Int64N(int64(time.Second)))) // #nosec G404 -- a sending gap, not a secret
		poll := cli.BuildPollCreation(j.Poll.Question, j.Poll.Options, 1)
		if pr, err := cli.SendMessage(ctx, to, poll); err == nil {
			if snd.poll != nil {
				snd.poll(snd.s.tenant, pr.ID, j.Poll.Options, to.ToNonAD())
			}
			keepPollSecret(ctx, cli, to, pr.ID, poll.GetMessageContextInfo().GetMessageSecret())
		} else {
			log.Printf("tenant %s: poll not sent: %v", snd.s.tenant, err)
			_, _ = cli.SendMessage(ctx, to, &waE2E.Message{Conversation: proto.String(numbersFallback(j.Poll.Options))})
		}
	}
	return resp.ID, nil
}

// numbersFallback asks for the answer by number when the poll could not be sent.
func numbersFallback(options []string) string {
	text := "*للرد اكتب رقمًا واحدًا:*"
	for i, o := range options {
		text += fmt.Sprintf("\n*%d*  %s", i+1, o)
	}
	return text
}
