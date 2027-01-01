// Package cocopay joins the platform to the CoCo Pay server (the open project
// github.com/sameh-abdelsalam/coco-pay, its own program and database on this server). The platform
// acts for every store with the server's admin key, a store's id there is its tenant id, and nothing
// about a payment is believed before it is read from that server.
package cocopay

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
)

// ErrOff: no CoCo Pay server is set (COCO_PAY_URL).
var ErrOff = errors.New("coco pay: no server is set")

// errGone is the server's 404: no such payment, phone or store.
var errGone = errors.New("coco pay: not found")

// Client calls the server.
type Client struct {
	url, key, hook string
	http           *http.Client
}

// NewClient: url is where the server listens, key its ADMIN_KEY, and hook where it tells us what happened.
func NewClient(url, key, hook string) *Client {
	return &Client{url: strings.TrimRight(url, "/"), key: key, hook: hook, http: &http.Client{Timeout: 10 * time.Second}}
}

func (c *Client) do(ctx context.Context, tid uuid.UUID, method, path string, in, out any) error {
	if c.url == "" {
		return ErrOff
	}
	var body bytes.Buffer
	if in != nil {
		if err := json.NewEncoder(&body).Encode(in); err != nil {
			return err
		}
	}
	req, err := http.NewRequestWithContext(ctx, method, c.url+path, &body)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+c.key)
	req.Header.Set("X-Store", tid.String())
	res, err := c.http.Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = res.Body.Close() }()
	raw, err := io.ReadAll(io.LimitReader(res.Body, 4<<20))
	switch {
	case err != nil:
		return err
	case res.StatusCode == http.StatusNotFound:
		return errGone
	case res.StatusCode != http.StatusOK:
		return fmt.Errorf("coco pay: %s %s answered %d: %.300s", method, path, res.StatusCode, raw)
	}
	return json.Unmarshal(raw, out)
}

// saveStore makes the store on the server or brings its name and countdown up to date.
func (c *Client) saveStore(ctx context.Context, tid uuid.UUID, name string, minutes int) error {
	if name = strings.TrimSpace(name); name == "" {
		name = "المتجر"
	}
	if r := []rune(name); len(r) > 80 {
		name = string(r[:80])
	}
	return c.do(ctx, tid, http.MethodPut, "/v1/stores/"+tid.String(), map[string]any{"name": name, "webhook_url": c.hook, "minutes": minutes}, &struct{}{})
}

// DeleteStore forgets a store that left the platform: its phones, payments and transfers.
func (c *Client) DeleteStore(ctx context.Context, tid uuid.UUID) error {
	err := c.do(ctx, tid, http.MethodDelete, "/v1/stores/"+tid.String(), nil, &struct{}{})
	if errors.Is(err, ErrOff) || errors.Is(err, errGone) {
		return nil
	}
	return err
}

type account struct {
	Type  string `json:"type"`
	Value string `json:"value"`
}

type paymentInput struct {
	Reference string            `json:"reference"`
	Label     string            `json:"label"`
	Amount    int64             `json:"amount"`
	Accounts  []account         `json:"accounts"`
	Contact   map[string]string `json:"contact"`
	ValidFor  int               `json:"valid_for"`
	Since     *time.Time        `json:"since,omitempty"`
}

type payment struct {
	ID        string   `json:"id"`
	Reference string   `json:"reference"`
	Amount    int64    `json:"amount"`
	Status    string   `json:"status"`
	Claims    []string `json:"claims"`
	PayURL    string   `json:"pay_url"`
	PaidBy    string   `json:"paid_by"`
	Transfer  *struct {
		ID     string   `json:"id"`
		Amount int64    `json:"amount"`
		Last4  []string `json:"last4"`
	} `json:"transfer"`
}

type device struct {
	ID         string    `json:"id"`
	Name       string    `json:"name"`
	CreatedAt  time.Time `json:"created_at"`
	LastSeenAt time.Time `json:"last_seen_at"`
	Health     struct {
		AppVersion string `json:"app_version"`
		SMS        bool   `json:"sms"`
		Battery    bool   `json:"battery"`
		Senders    int    `json:"senders"`
		Waiting    int    `json:"waiting"`
		Unclear    int    `json:"unclear"`
	} `json:"health"`
}
