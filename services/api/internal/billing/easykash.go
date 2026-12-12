package billing

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha512"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// EasyKash API (docs at easykash.gitbook.io, "Direct Payment Hosted"); a var so tests can point it at a fake.
var apiBase = "https://back.easykash.net"

// EasyKash creates hosted payment links and signs its payment callbacks.
type EasyKash struct {
	APIKey     string
	HMACSecret string
	Client     *http.Client
}

// Ready reports whether both keys from the EasyKash integration settings are set.
func (e EasyKash) Ready() bool { return e.APIKey != "" && e.HMACSecret != "" }

// PayRequest is the body of a Direct Pay link; every field is required by EasyKash.
type PayRequest struct {
	Amount            float64 `json:"amount"`
	Currency          string  `json:"currency"`
	PaymentOptions    []int   `json:"paymentOptions"`
	CashExpiry        int     `json:"cashExpiry"` // hours a Fawry or Aman code stays payable (EasyKash default 3)
	Name              string  `json:"name"`
	Email             string  `json:"email"`
	Mobile            string  `json:"mobile"`
	RedirectURL       string  `json:"redirectUrl"`
	CustomerReference string  `json:"customerReference"`
}

// post sends one API call with the API key and decodes a 200 answer into out.
func (e EasyKash) post(ctx context.Context, path string, in, out any) error {
	body, _ := json.Marshal(in)
	r, err := http.NewRequestWithContext(ctx, http.MethodPost, apiBase+path, bytes.NewReader(body))
	if err != nil {
		return err
	}
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("authorization", e.APIKey)
	c := e.Client
	if c == nil {
		c = &http.Client{Timeout: 20 * time.Second}
	}
	res, err := c.Do(r)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(res.Body, 64<<10))
	if res.StatusCode != http.StatusOK || json.Unmarshal(raw, out) != nil {
		return fmt.Errorf("easykash %s: status %d: %.300s", path, res.StatusCode, raw)
	}
	return nil
}

// CreateLink returns the hosted page the payer is sent to.
func (e EasyKash) CreateLink(ctx context.Context, req PayRequest) (string, error) {
	var out struct {
		RedirectURL string `json:"redirectUrl"`
	}
	if err := e.post(ctx, "/api/directpayv1/pay", req, &out); err != nil {
		return "", err
	}
	if out.RedirectURL == "" {
		return "", errors.New("easykash pay: no redirectUrl")
	}
	return out.RedirectURL, nil
}

// Inquiry is EasyKash's own answer on one payment (NEW, PAID, EXPIRED, FAILED, ...).
type Inquiry struct {
	Status        string `json:"status"`
	Amount        string `json:"Amount"`
	PaymentMethod string `json:"PaymentMethod"`
	EasykashRef   string `json:"easykashRef"`
}

// UnmarshalJSON accepts Amount and the reference as JSON strings or numbers.
func (q *Inquiry) UnmarshalJSON(b []byte) error {
	var c Callback // same field names and the same string-or-number reading
	if err := c.UnmarshalJSON(b); err != nil {
		return err
	}
	*q = Inquiry{Status: c.Status, Amount: c.Amount, PaymentMethod: c.PaymentMethod, EasykashRef: c.EasykashRef}
	return nil
}

// Inquire asks EasyKash for a payment's state by our customerReference (server to server with the
// API key over TLS, so it needs no signature).
func (e EasyKash) Inquire(ctx context.Context, customerReference string) (Inquiry, error) {
	var q Inquiry
	err := e.post(ctx, "/api/cash-api/inquire", map[string]string{"customerReference": customerReference}, &q)
	return q, err
}

// parseAmount reads an amount as EasyKash writes it ("10000.00", possibly "10,000.00"). Anything
// else — a sign, scientific notation, NaN, or a sum no plan could cost — is refused, so a strange
// signed amount can never overflow the piasters conversion or credit a fantasy sum.
func parseAmount(s string) (float64, error) {
	t := strings.ReplaceAll(strings.TrimSpace(s), ",", "")
	if t == "" || strings.ContainsAny(t, "+-eE") {
		return 0, errors.New("easykash: bad amount")
	}
	v, err := strconv.ParseFloat(t, 64)
	if err != nil || !(v >= 0 && v <= 10_000_000) { // written this way so NaN fails too
		return 0, errors.New("easykash: bad amount")
	}
	return v, nil
}

// Callback is EasyKash's server-to-server notice of a paid payment (values kept as sent).
type Callback struct {
	ProductCode       string `json:"ProductCode"`
	PaymentMethod     string `json:"PaymentMethod"`
	ProductType       string `json:"ProductType"`
	Amount            string `json:"Amount"`
	Status            string `json:"status"`
	EasykashRef       string `json:"easykashRef"`
	CustomerReference string `json:"customerReference"`
	SignatureHash     string `json:"signatureHash"`
}

// UnmarshalJSON accepts Amount and the references as JSON strings or numbers.
func (c *Callback) UnmarshalJSON(b []byte) error {
	var m map[string]json.RawMessage
	if err := json.Unmarshal(b, &m); err != nil {
		return err
	}
	str := func(k string) string {
		v, ok := m[k]
		if !ok {
			return ""
		}
		var s string
		if json.Unmarshal(v, &s) == nil {
			return s
		}
		return string(v) // a number as written
	}
	*c = Callback{
		ProductCode: str("ProductCode"), PaymentMethod: str("PaymentMethod"), ProductType: str("ProductType"),
		Amount: str("Amount"), Status: str("status"), EasykashRef: str("easykashRef"),
		CustomerReference: str("customerReference"), SignatureHash: str("signatureHash"),
	}
	return nil
}

var errBadSignature = errors.New("easykash: bad signature")

// Verify checks signatureHash: HMAC-SHA512 (hex) of ProductCode, Amount, ProductType,
// PaymentMethod, status, easykashRef and customerReference joined with no separator.
func (e EasyKash) Verify(c Callback) error {
	m := hmac.New(sha512.New, []byte(e.HMACSecret))
	m.Write([]byte(c.ProductCode + c.Amount + c.ProductType + c.PaymentMethod + c.Status + c.EasykashRef + c.CustomerReference))
	got, err := hex.DecodeString(c.SignatureHash)
	if err != nil || !hmac.Equal(got, m.Sum(nil)) {
		return errBadSignature
	}
	return nil
}
