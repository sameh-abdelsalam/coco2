package metachannels

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"time"
)

// graphBase is Meta's Graph API with the version every call uses; tests point it at a fake.
var graphBase = "https://graph.facebook.com/v24.0"

var graphHTTP = &http.Client{Timeout: 20 * time.Second}

// graphError is Meta's error answer; code 190 means the token is no longer valid.
type graphError struct {
	Status  int
	Code    int    `json:"code"`
	Subcode int    `json:"error_subcode"`
	Message string `json:"message"`
	UserMsg string `json:"error_user_msg"` // Meta's own explanation ("Invalid parameter" says little)
}

func (e *graphError) Error() string {
	if e.UserMsg != "" {
		return fmt.Sprintf("meta %d/%d/%d: %s: %s", e.Status, e.Code, e.Subcode, e.Message, e.UserMsg)
	}
	return fmt.Sprintf("meta %d/%d: %s", e.Status, e.Code, e.Message)
}

// tokenRevoked says the channel must be connected again.
func tokenRevoked(err error) bool {
	var ge *graphError
	return errors.As(err, &ge) && (ge.Code == 190 || ge.Status == http.StatusUnauthorized)
}

// graph calls one Graph API path. q carries query values (access_token among them); body, when not
// nil, is sent as JSON with POST.
func graph(ctx context.Context, method, path string, q url.Values, body any, out any) error {
	var rd io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return err
		}
		rd = bytes.NewReader(b)
	}
	// The token goes in the Authorization header, never the URL: Go puts the URL in transport errors.
	token := q.Get("access_token")
	rest := url.Values{}
	for k, v := range q {
		if k != "access_token" {
			rest[k] = v
		}
	}
	addr := graphBase + path
	if len(rest) > 0 {
		addr += "?" + rest.Encode()
	}
	req, err := http.NewRequestWithContext(ctx, method, addr, rd)
	if err != nil {
		return err
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := graphHTTP.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	if err != nil {
		return err
	}
	if res.StatusCode >= 300 {
		var e struct {
			Error graphError `json:"error"`
		}
		_ = json.Unmarshal(raw, &e)
		e.Error.Status = res.StatusCode
		return &e.Error
	}
	if out == nil {
		return nil
	}
	return json.Unmarshal(raw, out)
}

// SetGraphURL points every Graph call at another address (the E2E and load-test fake); empty keeps Meta's.
func SetGraphURL(u string) {
	if u != "" {
		graphBase = u
	}
}
