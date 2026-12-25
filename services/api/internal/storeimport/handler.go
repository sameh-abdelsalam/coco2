package storeimport

import (
	"context"
	"errors"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/platform/ratelimit"
)

const (
	taskTime  = 50 * time.Second // under the proxy's 60 seconds
	tasksHour = 2500             // of one store: 10,000 products read page by page are 1250, twice
)

// Handler answers POST /admin/store-import.
type Handler struct {
	limiter ratelimit.Limiter
	http    *http.Client
	// running bounds the tasks one server runs at once, so many stores moving in wait their turn.
	running chan struct{}
}

func NewHandler(limiter ratelimit.Limiter) *Handler {
	return &Handler{limiter: limiter, http: client, running: make(chan struct{}, 8)}
}

func (h *Handler) Routes(r chi.Router) { r.Post("/store-import", h.read) }

type request struct {
	URL      string `json:"url"`
	Platform string `json:"platform"`
	Task     string `json:"task"`
}

type response struct {
	Platform string    `json:"platform"`
	Label    string    `json:"label"`
	URL      string    `json:"url"`
	Currency string    `json:"currency"`
	Products []Product `json:"products"`
	Todo     []string  `json:"todo"`
	Missed   int       `json:"missed"`
	Cut      bool      `json:"cut"`
}

func (h *Handler) read(w http.ResponseWriter, r *http.Request) {
	var in request
	if err := httpx.DecodeJSON(r, &in, 64<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات غير صحيحة.", nil)
		return
	}
	// The limiter being down never stops a merchant: the tasks at once are bounded here too.
	if ok, _, _, err := h.limiter.Allow(r.Context(), "store-import:"+auth.TenantID(r).String(), tasksHour, time.Hour); err == nil && !ok {
		httpx.Error(w, http.StatusTooManyRequests, "rate_limited", "تمت قراءة صفحات كثيرة من متجرك السابق. حاول مرة أخرى بعد ساعة.", nil)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), taskTime)
	defer cancel()
	select {
	case h.running <- struct{}{}:
		defer func() { <-h.running }()
	case <-ctx.Done():
		httpx.Error(w, http.StatusServiceUnavailable, "busy", "الخدمة مشغولة الآن. حاول مرة أخرى بعد قليل.", nil)
		return
	}
	out, err := h.run(ctx, in)
	if err != nil {
		code, message := "store_unreadable", "تعذّر فتح هذا الرابط. تأكد أن متجرك يفتح منه، ثم حاول مرة أخرى."
		switch {
		case errors.Is(err, errAddress):
			code, message = "bad_url", "الرابط غير صحيح. اكتب رابط متجرك كما يظهر في المتصفح."
		case errors.Is(err, errBlocked):
			code, message = "store_blocked", "موقع متجرك أوقف القراءة الآلية. حاول مرة أخرى بعد ساعة، أو انقل منتجاتك بملف Excel."
		case errors.Is(err, errNotStore):
			code, message = "no_products", "لا توجد منتجات يمكن قراءتها في هذا الموقع. انقل منتجاتك بملف Excel بدلًا من الرابط."
		}
		httpx.Error(w, http.StatusUnprocessableEntity, code, message, nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": out})
}

func (h *Handler) run(ctx context.Context, in request) (response, error) {
	base, err := parseSite(in.URL)
	if err != nil {
		return response{}, err
	}
	s := &site{http: h.http, base: base}
	if in.Platform == "" {
		return open(ctx, s)
	}
	for _, r := range readers {
		if r.id == in.Platform && in.Task != "" {
			got, err := r.read(ctx, s, in.Task)
			return answerOf(r.id, r.label, s, got), err
		}
	}
	return response{}, errAddress
}

// open finds the platform of a store and gives its first products.
func open(ctx context.Context, s *site) (response, error) {
	home, err := s.get(ctx, s.url("/"))
	if home.at == nil {
		// Some stores open with "www." only, or without it only.
		if bare := bareHost(s.base); bare != s.base.Hostname() {
			s.base.Host = bare
		} else {
			s.base.Host = "www." + bare
		}
		if home, err = s.get(ctx, s.url("/")); home.at == nil {
			return response{}, err // it does not open at all
		}
	}
	if errors.Is(err, errLimited) {
		return response{}, err // it asked to slow down: nothing more is asked of it now
	}
	if !strings.Contains(home.at.Hostname(), ".") {
		return response{}, errAddress
	}
	s.base.Scheme, s.base.Host = home.at.Scheme, strings.ToLower(home.at.Host)
	failed := errNotStore
	if errors.Is(err, errBlocked) || errors.Is(err, errFailing) {
		failed = err
	}
	body := string(home.body) + "\n" + home.header.Get("X-Powered-By") // YouCan names itself there only
	for _, r := range inOrder(body) {
		got, err := r.read(ctx, s, "")
		if err != nil {
			if errors.Is(err, errLimited) {
				return response{}, err
			}
			if (errors.Is(err, errBlocked) || errors.Is(err, errFailing)) && r.signed(body) {
				failed = err
			}
			continue
		}
		if len(got.products) == 0 && len(got.todo) == 0 {
			continue
		}
		label := r.label
		for _, l := range pageLabels {
			if label == "" && strings.Contains(body, l.sign) {
				label = l.label
			}
		}
		out := answerOf(r.id, label, s, got)
		out.Currency = storeCurrency(body)
		return out, nil
	}
	if ctx.Err() != nil {
		return response{}, ctx.Err()
	}
	return response{}, failed
}

func (r reader) signed(home string) bool {
	for _, sign := range r.signs {
		if strings.Contains(home, sign) {
			return true
		}
	}
	return false
}

// inOrder puts the platforms the home page names first; the others are still tried, since a store
// may hide its platform. Reading page by page is always the last.
func inOrder(home string) []reader {
	var named, others []reader
	for _, r := range readers {
		if r.signed(home) {
			named = append(named, r)
		} else if !r.namedOnly {
			others = append(others, r)
		}
	}
	return append(named, others...)
}

var currencyCode = regexp.MustCompile(`"(?:currency_code|currencyCode|priceCurrency)"\s*:\s*"([A-Z]{3})"`)

func storeCurrency(home string) string {
	if m := currencyCode.FindStringSubmatch(home); m != nil {
		return m[1]
	}
	return ""
}

func answerOf(id, label string, s *site, got batch) response {
	out := response{Platform: id, Label: label, URL: s.base.String(), Products: got.products, Todo: got.todo, Missed: got.missed, Cut: got.cut}
	if out.Products == nil {
		out.Products = []Product{}
	}
	if out.Todo == nil {
		out.Todo = []string{}
	}
	return out
}
