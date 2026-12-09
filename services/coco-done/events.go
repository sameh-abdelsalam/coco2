package main

import (
	"context"
	"encoding/json"
	"log"
	"time"

	"github.com/redis/go-redis/v9"
)

// Event is what the API reads from the Redis stream. Types:
// connected, disconnected, logged_out, qr_success, message (customer wrote), sent, failed,
// restarted (CoCo Done started again; its in-memory queue for that store is empty).
type Event struct {
	Type    string `json:"type"`
	Tenant  string `json:"tenant"`
	Phone   string `json:"phone,omitempty"`    // customer number, international digits (2010...)
	Text    string `json:"text,omitempty"`     // customer text, e.g. "1"
	MsgID   string `json:"msg_id,omitempty"`   // WhatsApp message id
	Ref     string `json:"ref,omitempty"`      // caller reference (order id) for sent/failed
	ReplyTo string `json:"reply_to,omitempty"` // id of our message the customer quoted, if any
	Error   string `json:"error,omitempty"`
	At      string `json:"at"`
}

type publisher struct {
	rdb    *redis.Client
	stream string
}

func newPublisher(rdb *redis.Client, stream string) *publisher {
	return &publisher{rdb: rdb, stream: stream}
}

func (p *publisher) publish(e Event) {
	e.At = time.Now().UTC().Format(time.RFC3339Nano)
	b, _ := json.Marshal(e)
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	err := p.rdb.XAdd(ctx, &redis.XAddArgs{
		Stream: p.stream,
		MaxLen: 200000,
		Approx: true,
		Values: map[string]any{"type": e.Type, "tenant": e.Tenant, "data": string(b)},
	}).Err()
	if err != nil {
		log.Printf("publish %s for %s: %v", e.Type, e.Tenant, err)
	}
}
