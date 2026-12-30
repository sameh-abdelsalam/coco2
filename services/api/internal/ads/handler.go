package ads

import (
	"errors"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/platform/egypt"
	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/platform/money"
)

// Handler serves the dashboard's ad tracking routes and the public short links.
type Handler struct {
	store     *Store
	storeHost string
}

func NewHandler(store *Store) *Handler { return &Handler{store: store} }

// WithStoreHost sets the platform host every store opens on; campaign links may point only there or
// to the store's own domain (audit A58).
func (h *Handler) WithStoreHost(host string) *Handler {
	h.storeHost = host
	return h
}

// Routes are under /admin/ads.
func (h *Handler) Routes(r chi.Router) {
	r.Get("/ads/events", h.events)
	r.Post("/ads/events/retry", h.retry)
	r.Post("/ads/test/{platform}", h.test)
	r.Get("/ads/performance", h.performance)
	r.Get("/ads/sources", h.sources)
	r.Get("/ads/spend", h.listSpend)
	r.Put("/ads/spend", h.saveSpend)
	r.Get("/ads/links", h.listLinks)
	r.Post("/ads/links", h.createLink)
	r.Delete("/ads/links/{id}", h.deleteLink)
}

// PublicRoutes: GET /go/{code} opens a campaign link and counts the click (no login).
func (h *Handler) PublicRoutes(r chi.Router) { r.Get("/go/{code}", h.click) }

func validPlatform(p string) bool {
	for _, x := range Platforms {
		if x == p {
			return true
		}
	}
	return false
}

func (h *Handler) events(w http.ResponseWriter, r *http.Request) {
	status := r.URL.Query().Get("status")
	if status != "" && status != "sent" && status != "pending" && status != "failed" {
		status = ""
	}
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	list, health, err := h.store.Log(r.Context(), auth.TenantID(r), status, limit)
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": list, "health": health})
}

func (h *Handler) retry(w http.ResponseWriter, r *http.Request) {
	n, err := h.store.Retry(r.Context(), auth.TenantID(r))
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": map[string]int{"queued": n}, "message": "أُعيدت الأحداث الفاشلة إلى قائمة الإرسال"})
}

func (h *Handler) test(w http.ResponseWriter, r *http.Request) {
	p := chi.URLParam(r, "platform")
	if !validPlatform(p) {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "منصة غير معروفة.", nil)
		return
	}
	err := h.store.QueueTest(r.Context(), auth.TenantID(r), p)
	if errors.Is(err, ErrNotReady) {
		httpx.Error(w, http.StatusUnprocessableEntity, "not_ready", "فعّل المنصة واكتب المعرّف ورمز الوصول وشغّل الإرسال من المنصة، ثم احفظ قبل التجربة.", nil)
		return
	}
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"message": "أُرسل حدث تجريبي، وتظهر نتيجته في سجل الأحداث خلال ثوانٍ"})
}

// cairoToday is the start of the store's day; a UTC day would move two or three hours of orders to
// the day before.
func cairoToday() time.Time {
	n := time.Now().In(egypt.Cairo)
	return time.Date(n.Year(), n.Month(), n.Day(), 0, 0, 0, 0, egypt.Cairo)
}

// cairoDay reads a YYYY-MM-DD query value as a Cairo day.
func cairoDay(r *http.Request, key string, missing time.Time) time.Time {
	if v, err := time.ParseInLocation("2006-01-02", r.URL.Query().Get(key), egypt.Cairo); err == nil {
		return v
	}
	return missing
}

// period reads from/to (YYYY-MM-DD); default the last 30 days, at most a year.
func period(w http.ResponseWriter, r *http.Request) (time.Time, time.Time, bool) {
	to := cairoToday()
	from := cairoDay(r, "from", to.AddDate(0, 0, -29))
	to = cairoDay(r, "to", to)
	if to.Before(from) || to.Sub(from) > 366*24*time.Hour {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "اختر فترة صحيحة (سنة على الأكثر).", nil)
		return from, to, false
	}
	return from, to, true
}

func (h *Handler) performance(w http.ResponseWriter, r *http.Request) {
	from, to, ok := period(w, r)
	if !ok {
		return
	}
	list, err := h.store.Performance(r.Context(), auth.TenantID(r), from, to)
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": list})
}

var monthRe = regexp.MustCompile(`^20\d\d-(0[1-9]|1[0-2])$`)

func (h *Handler) listSpend(w http.ResponseWriter, r *http.Request) {
	month := r.URL.Query().Get("month")
	if !monthRe.MatchString(month) {
		month = time.Now().UTC().Format("2006-01")
	}
	list, err := h.store.ListSpend(r.Context(), auth.TenantID(r), month)
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": list})
}

func (h *Handler) saveSpend(w http.ResponseWriter, r *http.Request) {
	var in Spend
	if err := httpx.DecodeJSON(r, &in, 4<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الإنفاق غير صالحة.", nil)
		return
	}
	f := map[string]string{}
	if !monthRe.MatchString(in.Month) {
		f["month"] = "اختر الشهر."
	}
	if !validPlatform(in.Platform) {
		f["platform"] = "اختر المنصة."
	}
	if len([]rune(in.Campaign)) > 200 {
		f["campaign"] = "اسم الحملة طويل جدًا."
	}
	if in.Amount < 0 || in.Amount > money.Piasters(100_000_000_00) {
		f["amount"] = "اكتب مبلغًا صحيحًا."
	}
	if len(f) > 0 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "راجع بيانات الإنفاق.", f)
		return
	}
	if err := h.store.SaveSpend(r.Context(), auth.TenantID(r), in); err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": in, "message": "تم حفظ الإنفاق"})
}

func (h *Handler) listLinks(w http.ResponseWriter, r *http.Request) {
	list, err := h.store.ListLinks(r.Context(), auth.TenantID(r))
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": list})
}

func (h *Handler) createLink(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Name     string `json:"name"`
		URL      string `json:"url"`
		Platform string `json:"platform"`
	}
	if err := httpx.DecodeJSON(r, &in, 8<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الرابط غير صالحة.", nil)
		return
	}
	if f := ValidateLink(in.Name, in.URL); len(f) > 0 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "راجع بيانات الرابط.", f)
		return
	}
	if ok, err := h.ownAddress(r, in.URL); err != nil {
		httpx.Internal(w)
		return
	} else if !ok {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "راجع بيانات الرابط.",
			map[string]string{"url": "الرابط يجب أن يفتح صفحة من متجرك: رابط المتجر على المنصة أو نطاق متجرك الخاص."})
		return
	}
	if in.Platform != "" && !validPlatform(in.Platform) {
		in.Platform = ""
	}
	l, err := h.store.CreateLink(r.Context(), auth.TenantID(r), in.Name, in.URL, in.Platform)
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"data": l, "message": "تم إنشاء الرابط المختصر"})
}

func (h *Handler) deleteLink(w http.ResponseWriter, r *http.Request) {
	err := h.store.DeleteLink(r.Context(), auth.TenantID(r), chi.URLParam(r, "id"))
	if errors.Is(err, ErrNotFound) {
		httpx.Error(w, http.StatusNotFound, "not_found", "الرابط غير موجود.", nil)
		return
	}
	if err != nil {
		httpx.Internal(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) click(w http.ResponseWriter, r *http.Request) {
	target, err := h.store.Click(r.Context(), chi.URLParam(r, "code"))
	if errors.Is(err, ErrNotFound) {
		http.Error(w, "الرابط غير موجود", http.StatusNotFound)
		return
	}
	if err != nil {
		http.Error(w, "تعذر فتح الرابط الآن.", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	http.Redirect(w, r, target, http.StatusFound)
}

// ownAddress says whether a link target opens the store itself: the platform host, the store's subdomain or its
// own domain (with or without www). A short link on CoCo Orders' domain used to send anyone to any site
// the merchant typed, an open redirect (audit A58).
func (h *Handler) ownAddress(r *http.Request, target string) (bool, error) {
	if h.storeHost == "" {
		return true, nil // development: no platform host set
	}
	u, err := url.Parse(strings.TrimSpace(target))
	if err != nil {
		return false, nil
	}
	host := strings.ToLower(u.Hostname())
	if host == strings.ToLower(hostOnly(h.storeHost)) {
		return true, nil
	}
	if slug, ok := auth.SubdomainSlug(host, hostOnly(h.storeHost)); ok {
		own, err := h.store.Slug(r.Context(), auth.TenantID(r))
		return own == slug, err
	}
	domain, err := h.store.OwnDomain(r.Context(), auth.TenantID(r))
	if err != nil || domain == "" {
		return false, err
	}
	domain = strings.ToLower(domain)
	return host == domain || host == "www."+domain, nil
}

func hostOnly(h string) string {
	if u, err := url.Parse("https://" + strings.TrimPrefix(strings.TrimPrefix(h, "https://"), "http://")); err == nil {
		return u.Hostname()
	}
	return h
}
