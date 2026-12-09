package main

import (
	"testing"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/store"
	waLog "go.mau.fi/whatsmeow/util/log"
)

// newTestSession builds a session that can be stopped and disconnected without a WhatsApp socket.
func newTestSession(tenant string) *session {
	return &session{tenant: tenant, client: whatsmeow.NewClient(&store.Device{}, waLog.Noop), sender: &sender{done: make(chan struct{})}}
}

func stopped(snd *sender) bool {
	select {
	case <-snd.done:
		return true
	default:
		return false
	}
}

func TestDropIfCurrentOnlyForgetsItsOwnSession(t *testing.T) {
	m := newManager(config{}, nil, nil, nil)
	old := newTestSession("T")
	fresh := newTestSession("T")
	m.sessions["T"] = fresh

	// A dead attempt (replaced in the manager) stops itself but must not touch the live one.
	m.dropIfCurrent(old)
	if m.get("T") != fresh {
		t.Fatal("a dead attempt dropped the live session")
	}
	if !stopped(old.sender) {
		t.Error("the dead attempt was not stopped")
	}

	// The current attempt is stopped and forgotten.
	m.dropIfCurrent(fresh)
	if m.get("T") != nil {
		t.Error("the current session was not forgotten")
	}
	if !stopped(fresh.sender) {
		t.Error("the current session was not stopped")
	}
}
