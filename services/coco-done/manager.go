package main

import (
	"context"
	"errors"
	"log"
	"sync"
	"time"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/store/sqlstore"
	"go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
	waLog "go.mau.fi/whatsmeow/util/log"
)

var errNoSession = errors.New("whatsapp is not linked for this store")

// session is one merchant's WhatsApp number.
type session struct {
	tenant string
	client *whatsmeow.Client
	sender *sender

	mu     sync.Mutex
	qr     string    // latest QR code while linking
	qrAt   time.Time // when it was issued
	paired bool
}

type manager struct {
	cfg       config
	container *sqlstore.Container
	table     *sessionTable
	pub       *publisher
	polls     pollMemory // options of the polls sent, to read the votes

	mu       sync.RWMutex
	sessions map[string]*session

	linkMu    sync.Mutex
	linkLocks map[string]*sync.Mutex // one link attempt at a time per store
}

func newManager(cfg config, c *sqlstore.Container, t *sessionTable, p *publisher) *manager {
	return &manager{cfg: cfg, container: c, table: t, pub: p,
		sessions: map[string]*session{}, linkLocks: map[string]*sync.Mutex{}}
}

// lockLink serializes the link attempts of one store. The QR dialog asks again every few seconds;
// without this, a second attempt arriving before the first has its QR code would kill it and start
// over, and on a slow WhatsApp handshake the polls would keep killing every attempt for ever.
func (m *manager) lockLink(tenant string) *sync.Mutex {
	m.linkMu.Lock()
	defer m.linkMu.Unlock()
	lk := m.linkLocks[tenant]
	if lk == nil {
		lk = &sync.Mutex{}
		m.linkLocks[tenant] = lk
	}
	return lk
}

// restoreAll reconnects every linked number after a restart (no new QR scan needed).
func (m *manager) restoreAll(ctx context.Context) error {
	rows, err := m.table.all(ctx)
	if err != nil {
		return err
	}
	restored := 0
	for tenant, jidStr := range rows {
		jid, err := types.ParseJID(jidStr)
		if err != nil {
			log.Printf("tenant %s: bad jid: %v", tenant, err)
			continue
		}
		dev, err := m.container.GetDevice(ctx, jid)
		if err != nil {
			// A failed read is not a missing device: keep the row so the next restart can restore it.
			log.Printf("tenant %s: read device: %v", tenant, err)
			continue
		}
		if dev == nil {
			log.Printf("tenant %s: device missing, needs a new link", tenant)
			if err := m.table.remove(ctx, tenant); err != nil {
				log.Printf("tenant %s: remove stale row: %v", tenant, err)
			}
			continue
		}
		s := m.newSession(tenant, whatsmeow.NewClient(dev, waLog.Stdout("wa/"+tenant, "WARN", false)))
		s.paired = true
		// The send queue lives in memory and is empty now: the API puts back what it handed
		// before this moment, so a restart never loses a message (owner 2026-12-07).
		m.pub.publish(Event{Type: "restarted", Tenant: tenant})
		if err := s.client.Connect(); err != nil {
			log.Printf("tenant %s: connect: %v", tenant, err)
		}
		restored++
	}
	log.Printf("restored %d sessions", restored)
	return nil
}

func (m *manager) newSession(tenant string, cli *whatsmeow.Client) *session {
	s := &session{tenant: tenant, client: cli}
	s.sender = newSender(m.cfg, s, m.pub)
	s.sender.poll = m.polls.remember
	cli.AddEventHandler(func(evt any) { m.onEvent(s, evt) })
	m.mu.Lock()
	m.sessions[tenant] = s
	m.mu.Unlock()
	return s
}

func (m *manager) get(tenant string) *session {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.sessions[tenant]
}

// startLink returns the current QR code for the store, creating a fresh device when needed.
// The whole attempt runs under the store's link lock, so the QR dialog's repeated asks either
// reuse this attempt's code or wait for it, never kill it.
func (m *manager) startLink(tenant string) (string, bool, error) {
	lk := m.lockLink(tenant)
	lk.Lock()
	defer lk.Unlock()

	if s := m.get(tenant); s != nil {
		s.mu.Lock()
		paired, qr, fresh := s.paired, s.qr, time.Since(s.qrAt) < 50*time.Second
		s.mu.Unlock()
		if paired {
			return "", true, nil
		}
		if qr != "" && fresh {
			return qr, false, nil
		}
		m.drop(tenant)
	}

	cli := whatsmeow.NewClient(m.container.NewDevice(), waLog.Stdout("wa/"+tenant, "WARN", false))
	s := m.newSession(tenant, cli)
	qrCh, err := cli.GetQRChannel(context.Background())
	if err != nil {
		m.dropIfCurrent(s)
		return "", false, err
	}
	if err := cli.Connect(); err != nil {
		m.dropIfCurrent(s)
		return "", false, err
	}

	first := make(chan string, 1)
	go func() {
		sent := false
		for item := range qrCh {
			switch item.Event {
			case "code":
				s.mu.Lock()
				s.qr, s.qrAt = item.Code, time.Now()
				s.mu.Unlock()
				if !sent {
					first <- item.Code
					sent = true
				}
			case "success":
				m.pub.publish(Event{Type: "qr_success", Tenant: tenant})
			default: // timeout or error: the link attempt is over
				s.mu.Lock()
				paired := s.paired
				s.mu.Unlock()
				if !paired {
					m.dropIfCurrent(s)
				}
				if !sent {
					close(first)
					sent = true
				}
			}
		}
	}()

	select {
	case code, ok := <-first:
		if !ok {
			return "", false, errors.New("could not get a QR code, try again")
		}
		return code, false, nil
	case <-time.After(20 * time.Second):
		m.dropIfCurrent(s)
		return "", false, errors.New("whatsapp did not answer, try again")
	}
}

// dropIfCurrent stops this attempt's session and forgets it, but only when no newer attempt
// replaced it in the manager: a dead attempt must never disconnect a live one.
func (m *manager) dropIfCurrent(s *session) {
	m.mu.Lock()
	if m.sessions[s.tenant] == s {
		delete(m.sessions, s.tenant)
	}
	m.mu.Unlock()
	s.sender.stop()
	s.client.Disconnect()
}

// drop disconnects without logging out (keeps nothing in memory).
func (m *manager) drop(tenant string) {
	m.mu.Lock()
	s := m.sessions[tenant]
	delete(m.sessions, tenant)
	m.mu.Unlock()
	if s != nil {
		s.sender.stop()
		s.client.Disconnect()
	}
}

// unlink logs the number out of WhatsApp and forgets it.
func (m *manager) unlink(ctx context.Context, tenant string) error {
	s := m.get(tenant)
	if s != nil && s.client.IsLoggedIn() {
		_ = s.client.Logout(ctx)
	}
	m.drop(tenant)
	return m.table.remove(ctx, tenant)
}

type status struct {
	Linked    bool   `json:"linked"`
	Connected bool   `json:"connected"`
	Phone     string `json:"phone,omitempty"`
	Queued    int    `json:"queued"`
}

func (m *manager) status(tenant string) status {
	s := m.get(tenant)
	if s == nil {
		return status{}
	}
	st := status{Linked: s.client.IsLoggedIn(), Connected: s.client.IsConnected(), Queued: s.sender.queued()}
	if s.client.Store.ID != nil {
		st.Phone = s.client.Store.ID.User
	}
	return st
}

func (m *manager) closeAll() {
	m.mu.Lock()
	all := m.sessions
	m.sessions = map[string]*session{}
	m.mu.Unlock()
	for _, s := range all {
		s.sender.stop()
		s.client.Disconnect()
	}
}

func (m *manager) onEvent(s *session, evt any) {
	switch e := evt.(type) {
	case *events.PairSuccess:
		s.mu.Lock()
		s.paired, s.qr = true, ""
		s.mu.Unlock()
		if err := m.table.save(context.Background(), s.tenant, e.ID.String()); err != nil {
			log.Printf("tenant %s: save session: %v", s.tenant, err)
		}
	case *events.Connected:
		m.pub.publish(Event{Type: "connected", Tenant: s.tenant})
	case *events.Disconnected:
		m.pub.publish(Event{Type: "disconnected", Tenant: s.tenant})
	case *events.StreamReplaced:
		m.pub.publish(Event{Type: "disconnected", Tenant: s.tenant, Error: "opened on another device"})
	case *events.TemporaryBan:
		m.pub.publish(Event{Type: "banned", Tenant: s.tenant, Error: e.String()})
	case *events.LoggedOut:
		m.pub.publish(Event{Type: "logged_out", Tenant: s.tenant})
		go func() { _ = m.unlink(context.Background(), s.tenant) }()
	case *events.Message:
		m.onMessage(s, e)
	}
}

// onMessage forwards a customer's text (for example "1") to the API. Groups, status, newsletter
// posts and our own messages are ignored.
func (m *manager) onMessage(s *session, e *events.Message) {
	info := e.Info
	if info.IsFromMe || info.IsGroup ||
		info.Chat.Server == types.BroadcastServer || info.Chat.Server == types.NewsletterServer {
		return
	}
	if e.Message.GetPollUpdateMessage() != nil {
		go m.onPollVote(s, e)
		return
	}
	text := e.Message.GetConversation()
	replyTo := ""
	if ext := e.Message.GetExtendedTextMessage(); ext != nil {
		if text == "" {
			text = ext.GetText()
		}
		replyTo = ext.GetContextInfo().GetStanzaID()
	}
	if text == "" {
		return
	}
	m.pub.publish(Event{
		Type: "message", Tenant: s.tenant, Phone: m.phoneOf(s, info), Text: text,
		MsgID: info.ID, ReplyTo: replyTo,
	})
	// Reading the reply looks like a person and keeps the chat healthy.
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = s.client.MarkRead(ctx, []types.MessageID{info.ID}, time.Now(), info.Chat, info.Sender)
	}()
}

// phoneOf returns the customer's phone number even when WhatsApp addresses them by a hidden id (LID).
func (m *manager) phoneOf(s *session, info types.MessageInfo) string {
	if info.Sender.Server == types.DefaultUserServer {
		return info.Sender.User
	}
	if info.SenderAlt.Server == types.DefaultUserServer {
		return info.SenderAlt.User
	}
	if info.Sender.Server == types.HiddenUserServer {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if pn, err := s.client.Store.LIDs.GetPNForLID(ctx, info.Sender); err == nil && !pn.IsEmpty() {
			return pn.User
		}
	}
	return info.Sender.User
}
