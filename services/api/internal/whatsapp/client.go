package whatsapp

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"time"
)

// Client talks to services/coco-done over localhost HTTP.
type Client struct {
	baseURL string
	token   string
	http    *http.Client
}

func NewClient(baseURL, token string) *Client {
	return &Client{
		baseURL: "http://" + baseURL,
		token:   token,
		http:    &http.Client{Timeout: 10 * time.Second},
	}
}

// SendMessage hands one message to CoCo Done; poll, when not empty, is sent right after the text.
func (c *Client) SendMessage(ctx context.Context, tenant, phone, text, ref string, poll json.RawMessage) error {
	msg := map[string]any{"phone": phone, "text": text, "ref": ref}
	if len(poll) > 0 {
		msg["poll"] = poll
	}
	body, _ := json.Marshal(msg)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, fmt.Sprintf("%s/v1/stores/%s/messages", c.baseURL, tenant), bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+c.token)
	req.Header.Set("Content-Type", "application/json")
	resp, err := c.http.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return fmt.Errorf("coco-done returned status %d", resp.StatusCode)
	}
	return nil
}

// do calls CoCo Done and decodes its JSON answer into out (when given).
func (c *Client) do(ctx context.Context, method, path string, out any) error {
	req, err := http.NewRequestWithContext(ctx, method, c.baseURL+path, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+c.token)
	resp, err := c.http.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return fmt.Errorf("coco-done returned status %d", resp.StatusCode)
	}
	if out == nil || resp.StatusCode == http.StatusNoContent {
		return nil
	}
	return json.NewDecoder(resp.Body).Decode(out)
}

// Link starts linking the store's number: a QR code to scan, or linked=true when already linked.
func (c *Client) Link(ctx context.Context, tenant string) (map[string]any, error) {
	var out map[string]any
	err := c.do(ctx, http.MethodPost, "/v1/stores/"+tenant+"/link", &out)
	return out, err
}

// Status returns the number's connection state as CoCo Done sees it.
func (c *Client) Status(ctx context.Context, tenant string) (map[string]any, error) {
	var out map[string]any
	err := c.do(ctx, http.MethodGet, "/v1/stores/"+tenant, &out)
	return out, err
}

// Unlink logs the store's number out.
func (c *Client) Unlink(ctx context.Context, tenant string) error {
	return c.do(ctx, http.MethodDelete, "/v1/stores/"+tenant, nil)
}
