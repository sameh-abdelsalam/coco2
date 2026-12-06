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
	"time"
)

// EasyKash Direct Pay (hosted page): docs at easykash.gitbook.io, "Direct Payment Hosted".
const payURL = "https://back.easykash.net/api/directpayv1/pay"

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

// CreateLink returns the hosted page the payer is sent to.
func (e EasyKash) CreateLink(ctx context.Context, req PayRequest) (string, error) {
	body, _ := json.Marshal(req)
	r, err := http.NewRequestWithContext(ctx, http.MethodPost, payURL, bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("authorization", e.APIKey)
	c := e.Client
	if c == nil {
		c = &http.Client{Timeout: 20 * time.Second}
	}
	res, err := c.Do(r)
	if err != nil {
		return "", err
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(res.Body, 64<<10))
	var out struct {
		RedirectURL string `json:"redirectUrl"`
	}
	if res.StatusCode != http.StatusOK || json.Unmarshal(raw, &out) != nil || out.RedirectURL == "" {
		return "", fmt.Errorf("easykash pay: status %d: %.300s", res.StatusCode, raw)
	}
	return out.RedirectURL, nil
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
