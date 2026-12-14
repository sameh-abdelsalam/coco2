package metachannels

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"math"
	"net/http"
	"sync"
	"time"

	"coco/services/api/internal/platform/httpx"
)

// Meta's price of one delivered WhatsApp message to a number in Egypt, in US dollars, by template
// category. Meta publishes it only as a rate card (no price API; plan M1 research), so it lives
// here; the pound price is worked out from today's dollar rate (rateUSDEGP).
const (
	metaPricesDate = "2026-12-06"
	metaPricesURL  = "https://developers.facebook.com/docs/whatsapp/pricing"
)

var usdPerMessage = map[string]float64{CatUtility: 0.0036, CatMarketing: 0.0644}

// rateURL is a free daily USD rate list with no key (open.er-api.com; it asks for the credit link
// the dashboard shows).
var rateURL = "https://open.er-api.com/v6/latest/USD"

// usdEGP keeps the last good dollar rate in this server's memory for a day; a failed read keeps
// the old rate, and with none yet the prices are shown in dollars only.
var usdEGP struct {
	sync.Mutex
	rate float64
	day  string
	at   time.Time
}

// No redirects: the rate list is one fixed address; a redirect could point the server at an
// internal one.
var rateHTTP = &http.Client{Timeout: 10 * time.Second,
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

func rateUSDEGP(ctx context.Context) (float64, string) {
	usdEGP.Lock()
	defer usdEGP.Unlock()
	if usdEGP.rate > 0 && time.Since(usdEGP.at) < 24*time.Hour {
		return usdEGP.rate, usdEGP.day
	}
	if time.Since(usdEGP.at) < 10*time.Minute && usdEGP.rate == 0 {
		return 0, "" // the last try failed a moment ago; do not ask on every page view
	}
	rate, err := fetchRate(ctx)
	usdEGP.at = time.Now()
	if err != nil {
		slog.Warn("usd rate", "error", err)
		if usdEGP.rate > 0 {
			usdEGP.at = time.Now().Add(-23 * time.Hour) // try again in an hour, keep the old rate
		}
		return usdEGP.rate, usdEGP.day
	}
	usdEGP.rate, usdEGP.day = rate, time.Now().Format("2006-01-02")
	return usdEGP.rate, usdEGP.day
}

func fetchRate(ctx context.Context) (float64, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rateURL, nil)
	if err != nil {
		return 0, err
	}
	res, err := rateHTTP.Do(req)
	if err != nil {
		return 0, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return 0, fmt.Errorf("rate answer status %d", res.StatusCode)
	}
	var body struct {
		Result string             `json:"result"`
		Rates  map[string]float64 `json:"rates"`
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&body); err != nil {
		return 0, err
	}
	rate := body.Rates["EGP"]
	if body.Result != "success" || rate < 1 || rate > 10000 {
		return 0, fmt.Errorf("unexpected rate answer %q %v", body.Result, rate)
	}
	return rate, nil
}

type messagePrice struct {
	Category string  `json:"category"`
	USD      float64 `json:"usd"`
	EGP      float64 `json:"egp,omitempty"` // 0 when no dollar rate could be read yet
}

// metaPrices answers GET /admin/meta/whatsapp/prices: one message's price per category, in
// dollars as Meta lists it and in pounds at today's rate.
func (h *Handler) metaPrices(w http.ResponseWriter, r *http.Request) {
	rate, day := rateUSDEGP(context.WithoutCancel(r.Context()))
	list := []messagePrice{}
	for _, c := range []string{CatUtility, CatMarketing} {
		p := messagePrice{Category: c, USD: usdPerMessage[c]}
		if rate > 0 {
			p.EGP = math.Round(p.USD*rate*100) / 100
		}
		list = append(list, p)
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"prices": list, "pricesDate": metaPricesDate, "pricesUrl": metaPricesURL, "rate": rate, "rateDate": day})
}
