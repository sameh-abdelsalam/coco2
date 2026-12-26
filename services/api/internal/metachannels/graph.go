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
	"strings"
	"time"

	"coco/services/api/internal/platform/metaver"
)

// graphBase is Meta's Graph API with the version every call uses; tests point it at a fake.
var graphBase = metaver.Graph

// No redirects: a redirect would carry the Authorization header to wherever it points, and
// Graph answers the call itself or an error, never a redirect worth following.
var graphHTTP = &http.Client{Timeout: 20 * time.Second,
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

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
// secretParams are values that must never sit in a URL (Go puts the URL in transport errors, and
// those errors are logged): the app secret, the OAuth code and tokens being exchanged or inspected.
var secretParams = map[string]bool{
	"access_token": true, "client_secret": true, "code": true,
	"fb_exchange_token": true, "input_token": true,
}

func graph(ctx context.Context, method, path string, q url.Values, body any, out any) error {
	// The token goes in the Authorization header, never the URL.
	token := q.Get("access_token")
	// A POST with a secret among its values sends every value in the form body (the OAuth
	// exchange), so no secret sits in the URL and Meta reads one parameter set.
	formPost := method == http.MethodPost && body == nil
	if formPost {
		formPost = false
		for k := range q {
			if secretParams[k] && k != "access_token" {
				formPost = true
			}
		}
	}
	rest, form := url.Values{}, url.Values{}
	for k, v := range q {
		switch {
		case k == "access_token":
		case formPost:
			form[k] = v
		default:
			rest[k] = v
		}
	}
	var rd io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return err
		}
		rd = bytes.NewReader(b)
	} else if len(form) > 0 {
		rd = strings.NewReader(form.Encode())
	}
	addr := graphBase + path
	if len(rest) > 0 {
		addr += "?" + rest.Encode()
	}
	req, err := http.NewRequestWithContext(ctx, method, addr, rd)
	if err != nil {
		return redactErr(err)
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	} else if len(form) > 0 {
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	}
	res, err := graphHTTP.Do(req)
	if err != nil {
		return redactErr(err)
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
	if out == nil || len(raw) == 0 {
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

// redactErr strips secret query values from an error before it can reach a log. One call still
// carries a secret in its query (GET /debug_token needs input_token there); its transport error
// must not repeat it.
func redactErr(err error) error {
	var ue *url.Error
	if !errors.As(err, &ue) {
		return err
	}
	u, perr := url.Parse(ue.URL)
	if perr != nil {
		return fmt.Errorf("%s: %w", ue.Op, ue.Err)
	}
	q := u.Query()
	for k := range q {
		if secretParams[k] {
			q.Set(k, "redacted")
		}
	}
	u.RawQuery = q.Encode()
	return &url.Error{Op: ue.Op, URL: u.String(), Err: ue.Err}
}
