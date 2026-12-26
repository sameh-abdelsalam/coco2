package storefront

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"coco/services/api/internal/captcha"
	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/fairshare"
	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/platform/ratelimit"
	"coco/services/api/internal/storekeys"
)

// Handler serves /api/v1/storefront/* behind storekeys.RequireStore.
type Handler struct {
	svc     *Service
	limiter ratelimit.Limiter
	hub     *events.Hub
	check   *captcha.Checker
	share   *fairshare.PerStore // orders of one store being placed now
	orders  db.Slots            // orders of all stores being placed now
}

func NewHandler(svc *Service, limiter ratelimit.Limiter) *Handler {
	// Orders of one store wait for each other (its order number), each holding a database place, so
	// one store gets half of them at most and all stores three quarters (crowd test 2026-12-26: 4 was too few, buyers were refused).
	conns := 8
	if svc != nil && svc.pool != nil {
		conns = max(conns, int(svc.pool.Config().MaxConns))
	}
	return &Handler{svc: svc, limiter: limiter, share: fairshare.NewPerStore(conns/2, storekeys.TenantID), orders: make(db.Slots, conns*3/4)}
}

// WithLive lets the store's open pages follow its changes.
func (h *Handler) WithLive(hub *events.Hub) *Handler {
	h.hub = hub
	return h
}

func (h *Handler) Routes(r chi.Router) {
	r.With(h.limit("live", 600, 10*time.Minute)).Get("/live", h.live) // the store's pages: "changed"
	r.With(h.limit("live", 600, 10*time.Minute)).Get("/orders/{number}/live", h.live)
	r.Get("/config", h.config)
	r.Get("/page", h.page)            // a page of a full theme (name, ref, q, preview)
	r.Get("/pages/{slug}", h.landing) // landing pages (preview link aware)
	r.Get("/categories", h.categories)
	r.Get("/products", h.products)
	r.Get("/products/{ref}", h.product)
	r.With(h.limit("events", 600, 10*time.Minute)).Post("/events", h.event)
	// Cart writes answer with the customer's details and price a typed coupon, so they are
	// private (no-store) and counted tighter than the store-wide visitor limit: a script
	// guessing coupon codes or opening carts in bulk stops here. 600, like events: many buyers
	// share one mobile carrier address.
	r.With(h.limit("cart", 600, 10*time.Minute), private).Post("/carts", h.createCart)
	r.With(h.limit("restore", 60, 10*time.Minute), private).Get("/carts/restore/{token}", h.restoreCart)
	r.With(private).Get("/carts/{id}", h.getCart)
	r.With(h.limit("cart", 600, 10*time.Minute), private).Patch("/carts/{id}", h.updateCart)
	r.With(private).Post("/carts/{id}/checkout", h.checkout)
	r.With(h.limit("check", 120, 10*time.Minute), private).Post("/carts/{id}/check", h.checkPicture)
	r.With(h.limit("check", 120, 10*time.Minute), private).Post("/carts/{id}/check/{check}", h.checkAnswer)
	// Tracking by order number, with the phone when typed (owner, 2026-12-02). A phone alone lists
	// nothing (F-P2, 2026-12-08): anyone could read another person's orders by typing their number.
	r.With(h.limit("track", 60, time.Minute), private).Get("/orders/{number}", h.trackOrder)
	r.With(h.limit("track", 60, time.Minute), private).Post("/orders/{number}/transfer-reference", h.transferReference)
}

// live tells an open page that what it shows changed (events.ServeGuest): the order in the
// address, or the store's catalog and settings. The page then reads its own address again.
func (h *Handler) live(w http.ResponseWriter, r *http.Request) {
	if h.hub == nil {
		httpx.Error(w, http.StatusServiceUnavailable, "busy", "المتابعة المباشرة غير متاحة الآن.", nil)
		return
	}
	id := ""
	if number := chi.URLParam(r, "number"); number != "" {
		var err error
		if id, err = h.svc.orderID(r.Context(), storekeys.TenantID(r), number); err != nil {
			writeError(w, err)
			return
		}
	}
	h.hub.ServeGuest(storekeys.TenantID(r).String(), id, w, r)
}

// private marks an answer that carries one customer's cart or order: no cache may keep it.
func private(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

// limit counts per visitor address and store, on top of the store-wide limit, for the routes a
// script could abuse (placing orders, guessing order numbers).
func (h *Handler) limit(name string, n int, window time.Duration) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if h.limiter != nil && visitorIP(r) != "" {
				key := "sf:" + name + ":" + storekeys.TenantID(r).String() + ":" + clientIP(r) // address only: the port changes every connection
				if ok, _, retry, err := h.limiter.Allow(r.Context(), key, n, window); err == nil && !ok {
					w.Header().Set("Retry-After", strconv.Itoa(max(1, int(retry.Seconds()))))
					httpx.Error(w, http.StatusTooManyRequests, "rate_limited", "محاولات كثيرة، حاول بعد قليل.", nil)
					return
				}
			}
			next.ServeHTTP(w, r)
		})
	}
}

func writeError(w http.ResponseWriter, err error) {
	var ce *CheckoutError
	var ve *orders.ValidationError
	var se *orders.StepError
	switch {
	case errors.As(err, &se):
		httpx.Error(w, http.StatusUnprocessableEntity, "step_refused", se.Message, nil)
	case errors.As(err, &ce):
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "راجع بيانات الطلب.", ce.Fields)
	case errors.As(err, &ve):
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "راجع بيانات الطلب.", ve.Fields)
	case errors.Is(err, ErrNotFound), errors.Is(err, orders.ErrNotFound):
		httpx.Error(w, http.StatusNotFound, "not_found", "غير موجود.", nil)
	case errors.Is(err, ErrInvalidCart):
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "راجع السلة.", map[string]string{"items": "الكمية من 1 إلى 99 لكل منتج، و50 منتجًا على الأكثر."})
	case errors.Is(err, ErrCartChanged):
		httpx.Error(w, http.StatusConflict, "cart_changed", "تغيّرت السلة أثناء إتمام الطلب، راجعها وأكمل الطلب مرة أخرى.", nil)
	case errors.Is(err, ErrCartOrdered):
		httpx.Error(w, http.StatusConflict, "cart_ordered", "تم إرسال هذه السلة كطلب بالفعل، ابدأ سلة جديدة.", nil)
	case errors.Is(err, orders.ErrCheckNeeded):
		httpx.Error(w, http.StatusConflict, "check_needed", "أكمل خطوة التحقق لإتمام الطلب.", nil)
	case errors.Is(err, ErrStoreClosed):
		httpx.Error(w, http.StatusConflict, "store_closed", "المتجر لا يستقبل طلبات الآن.", nil)
	default:
		httpx.Internal(w)
	}
}

func (h *Handler) config(w http.ResponseWriter, r *http.Request) {
	c, err := h.svc.PublicConfig(r.Context(), storekeys.TenantID(r))
	if err != nil {
		writeError(w, err)
		return
	}
	writePublic(w, r, 10, c)
}

func (h *Handler) categories(w http.ResponseWriter, r *http.Request) {
	list, err := h.svc.Categories(r.Context(), storekeys.TenantID(r))
	if err != nil {
		writeError(w, err)
		return
	}
	writePublic(w, r, 10, map[string]any{"data": list})
}

func (h *Handler) products(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	page, _ := strconv.Atoi(q.Get("page"))
	limit, _ := strconv.Atoi(q.Get("limit"))
	res, err := h.svc.Products(r.Context(), storekeys.TenantID(r), ProductQuery{Category: q.Get("category"), Search: q.Get("q"), Sort: q.Get("sort"), Page: page, Limit: limit})
	if err != nil {
		writeError(w, err)
		return
	}
	writePublic(w, r, 10, res)
}

func (h *Handler) product(w http.ResponseWriter, r *http.Request) {
	p, err := h.svc.Product(r.Context(), storekeys.TenantID(r), chi.URLParam(r, "ref"))
	if err != nil {
		writeError(w, err)
		return
	}
	writePublic(w, r, 10, p)
}

func cartID(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusNotFound, "not_found", "السلة غير موجودة.", nil)
		return uuid.Nil, false
	}
	return id, true
}

func (h *Handler) createCart(w http.ResponseWriter, r *http.Request) {
	var p CartPatch
	if r.ContentLength != 0 {
		if err := httpx.DecodeJSON(r, &p, 64<<10); err != nil {
			httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
			return
		}
	}
	if !h.phoneAllowed(w, r, p) {
		return
	}
	c, err := h.svc.CreateCart(r.Context(), storekeys.TenantID(r), p)
	if err != nil {
		writeError(w, err)
		return
	}
	h.svc.setCartClient(r.Context(), storekeys.TenantID(r), c.ID, visitorIP(r), r.UserAgent(), h.svc.timedCart(r))
	httpx.JSON(w, http.StatusCreated, c)
}

func (h *Handler) getCart(w http.ResponseWriter, r *http.Request) {
	id, ok := cartID(w, r)
	if !ok {
		return
	}
	c, err := h.svc.GetCart(r.Context(), storekeys.TenantID(r), id)
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, c)
}

// restoreCart reopens the cart a recovery message links to.
func (h *Handler) restoreCart(w http.ResponseWriter, r *http.Request) {
	c, err := h.svc.RestoreCart(r.Context(), storekeys.TenantID(r), chi.URLParam(r, "token"))
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, c)
}

func (h *Handler) updateCart(w http.ResponseWriter, r *http.Request) {
	id, ok := cartID(w, r)
	if !ok {
		return
	}
	var p CartPatch
	if err := httpx.DecodeJSON(r, &p, 64<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	if !h.phoneAllowed(w, r, p) {
		return
	}
	c, err := h.svc.UpdateCart(r.Context(), storekeys.TenantID(r), id, p)
	if err != nil {
		writeError(w, err)
		return
	}
	h.svc.setCartClient(r.Context(), storekeys.TenantID(r), c.ID, visitorIP(r), r.UserAgent(), h.svc.timedCart(r))
	httpx.JSON(w, http.StatusOK, c)
}

// checkoutWait is how long an order waits for its store's turn: well under the 30 s the page waits.
var checkoutWait = 12 * time.Second // tests shorten it

// orderTurn waits for one of the store's places, then one of all stores'; nil: none came free and the page was told to come back.
func (h *Handler) orderTurn(w http.ResponseWriter, r *http.Request, tid uuid.UUID) (leave func()) {
	ctx, cancel := context.WithTimeout(r.Context(), checkoutWait)
	defer cancel()
	store, err := h.share.Take(ctx, tid)
	if err != nil {
		db.Busy(w, r)
		return nil
	}
	free, err := h.orders.Take(ctx)
	if err != nil {
		store()
		db.Busy(w, r)
		return nil
	}
	return func() { free(); store() } // not «leave»: that is this function itself by then
}

func (h *Handler) checkout(w http.ResponseWriter, r *http.Request) {
	id, ok := cartID(w, r)
	if !ok {
		return
	}
	var in CheckoutInput
	if err := httpx.DecodeJSON(r, &in, 16<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	// Before the puzzle and the tries are counted: a busy answer ran nothing, and the page sends it again.
	leave := h.orderTurn(w, r, storekeys.TenantID(r))
	if leave == nil {
		return
	}
	defer leave()
	in.Check = h.buyerCheck(r, id, in.Check)
	if !h.checkoutAllowed(w, r, id, &in) {
		return
	}
	res, err := h.svc.Checkout(r.Context(), storekeys.TenantID(r), id, in)
	if errors.Is(err, orders.ErrTooManyTries) {
		h.tooMany(w, r, id, in, time.Hour)
		return
	}
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, res)
}

func (h *Handler) trackOrder(w http.ResponseWriter, r *http.Request) {
	t, err := h.svc.TrackOrder(r.Context(), storekeys.TenantID(r), chi.URLParam(r, "number"), r.URL.Query().Get("phone"))
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, t)
}

func (h *Handler) transferReference(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Phone       string `json:"phone"`
		Reference   string `json:"reference"`
		SenderPhone string `json:"senderPhone"`
	}
	if err := httpx.DecodeJSON(r, &req, 4<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	if err := h.svc.SubmitTransferReference(r.Context(), storekeys.TenantID(r), chi.URLParam(r, "number"), req.Phone, req.Reference, req.SenderPhone); err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]string{"message": "تم استلام رقم العملية، وجارٍ التحقق من التحويل."})
}

// Checkout tries in an hour. Buyers of one mobile carrier share an address (CGNAT), so the address
// alone is refused only at a number no crowd of buyers reaches; past browserTries from one address
// and one browser, or addressHolds from the address whatever the browser says it is, the order is
// taken and held for the merchant (owner, 2026-12-25).
const (
	addressTries = 300
	addressHolds = 100
	browserTries = 20
)

func (h *Handler) checkoutAllowed(w http.ResponseWriter, r *http.Request, cart uuid.UUID, in *CheckoutInput) bool {
	if h.limiter == nil || visitorIP(r) == "" {
		return true
	}
	ctx, tid := r.Context(), storekeys.TenantID(r)
	base := tid.String() + ":" + clientIP(r)
	ok, _, retry, err := h.limiter.Allow(ctx, "sf:checkout:"+base, addressTries, time.Hour)
	if err != nil {
		return true // Redis is down: never block a real buyer
	}
	if !ok {
		h.tooMany(w, r, cart, *in, retry)
		return false
	}
	// These two count carts, not calls: a buyer who meets the picture check sends the order twice.
	first, _, _, err := h.limiter.Allow(ctx, "sf:checkout:cart:"+tid.String()+":"+cart.String(), 1, time.Hour)
	if err != nil {
		return true
	}
	browser := sha256.Sum256([]byte(r.UserAgent()))
	if h.carts(ctx, "sf:checkout:"+base+":"+hex.EncodeToString(browser[:8]), first) > browserTries {
		in.Suspect = append(in.Suspect, "محاولات طلب كثيرة من جهاز واحد خلال ساعة")
	} else if h.carts(ctx, "sf:checkout:carts:"+base, first) > addressHolds {
		in.Suspect = append(in.Suspect, "محاولات طلب كثيرة جدًا من نفس الشبكة خلال ساعة")
	}
	return true
}

// carts reads how many carts a counter saw this hour, after adding this one when it is new.
func (h *Handler) carts(ctx context.Context, key string, add bool) int {
	if add {
		_, _, _, _ = h.limiter.Allow(ctx, key, addressTries, time.Hour)
	}
	c, ok := h.limiter.(interface {
		Count(context.Context, string) (int, error)
	})
	if !ok {
		return 0
	}
	n, _ := c.Count(ctx, key) // Redis is down: never doubt a real buyer
	return n
}

// tooMany refuses a checkout past the limits and records it for the merchant, a few an hour: a
// script must not make each refusal cost a read.
func (h *Handler) tooMany(w http.ResponseWriter, r *http.Request, cart uuid.UUID, in CheckoutInput, retry time.Duration) {
	ctx, tid := r.Context(), storekeys.TenantID(r)
	if ok, _, _, err := h.limiter.Allow(ctx, "sf:refused:"+tid.String()+":"+clientIP(r), 20, time.Hour); err == nil && ok {
		h.svc.refuseBusy(ctx, tid, cart, in)
	}
	w.Header().Set("Retry-After", strconv.Itoa(max(1, int(retry.Seconds()))))
	httpx.Error(w, http.StatusTooManyRequests, "rate_limited", "محاولات كثيرة، حاول بعد قليل.", nil)
}

// phonesPerAddress caps how many different phones one address may put on carts in an hour (F-P1):
// each phone may later get a recovery message at the store's Meta cost, so a script typing other
// people's numbers stops here. Mobile carriers share addresses (CGNAT), hence a generous number.
const phonesPerAddress = 30

// phoneAllowed counts a phone the first time this address uses it in the hour; false answers 429.
func (h *Handler) phoneAllowed(w http.ResponseWriter, r *http.Request, p CartPatch) bool {
	if h.limiter == nil || visitorIP(r) == "" || p.Phone == nil || strings.TrimSpace(*p.Phone) == "" {
		return true
	}
	base := "sf:cartphone:" + storekeys.TenantID(r).String() + ":" + clientIP(r)
	if fresh, _, _, err := h.limiter.Allow(r.Context(), base+":"+canonicalMobile(*p.Phone), 1, time.Hour); err != nil || !fresh {
		return true // a phone this address already used, or Redis down: never block a real buyer
	}
	if ok, _, retry, err := h.limiter.Allow(r.Context(), base, phonesPerAddress, time.Hour); err == nil && !ok {
		w.Header().Set("Retry-After", strconv.Itoa(max(1, int(retry.Seconds()))))
		httpx.Error(w, http.StatusTooManyRequests, "rate_limited", "محاولات كثيرة، حاول بعد قليل.", nil)
		return false
	}
	return true
}

// visitorIP is the buyer's address, or "" when the store's own server calls with its secret key:
// all its buyers would share that one address, so it is never counted against them.
func visitorIP(r *http.Request) string {
	if c, _ := storekeys.FromContext(r.Context()); c.Kind == storekeys.Secret {
		return ""
	}
	return clientIP(r)
}
