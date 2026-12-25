package orders

import (
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/platform/httpx"
)

// Handler serves the orders admin API (docs/04_API_CONTRACTS.md, section 3.1).
type Handler struct {
	store *Store
	// Heavy, when set, caps how many bulk operations one store runs at once (fairshare, plan C6).
	Heavy func(http.Handler) http.Handler
}

// NewHandler returns the orders handler.
func NewHandler(store *Store) *Handler { return &Handler{store: store} }

// Routes mounts the order endpoints under /api/v1/admin.
func (h *Handler) Routes(r chi.Router) {
	r.Get("/orders", h.List)
	r.Post("/orders", h.Create)
	r.Get("/orders/refused", h.ListRefused)
	r.Get("/orders/{id}", h.Get)
	r.Put("/orders/{id}", h.Update)
	r.Delete("/orders/{id}", h.Delete)
	r.Post("/orders/{id}/actions/{action}", h.Action)
	bulk := r
	if h.Heavy != nil {
		bulk = r.With(h.Heavy)
	}
	bulk.Post("/orders/bulk/status", h.BulkStatus)
	bulk.Post("/orders/bulk/ship", h.BulkShip)
	r.Post("/orders/{id}/transfer-reference", h.TransferReference)
	r.Post("/orders/{id}/refusal-disputed", h.DisputeRefusal) // the courier's mistake: out of the platform rating
	r.Get("/orders/{id}/pay-link", h.PayLink)
	r.Post("/orders/{id}/resend", h.Resend)
	r.Get("/transfers/incoming", h.ListIncoming)
	r.Post("/transfers/incoming", h.AddIncoming)
}

func actorName(r *http.Request) string {
	c, _ := auth.ClaimsFromContext(r.Context())
	return c.Name
}

func writeError(w http.ResponseWriter, err error) {
	var ve *ValidationError
	var se *StepError
	switch {
	case errors.As(err, &se):
		httpx.Error(w, http.StatusUnprocessableEntity, "step_refused", se.Message, nil)
	case errors.As(err, &ve):
		httpx.Error(w, http.StatusUnprocessableEntity, "validation", "راجع الحقول المطلوبة.", ve.Fields)
	case errors.Is(err, ErrNotFound):
		httpx.Error(w, http.StatusNotFound, "not_found", err.Error(), nil)
	default:
		httpx.Internal(w)
	}
}

func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	p := ParseListParams(r.URL.Query(), h.store.now(), h.store.loc)
	page, err := h.store.List(r.Context(), auth.TenantID(r), p)
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, page)
}

func (h *Handler) Get(w http.ResponseWriter, r *http.Request) {
	v, err := h.store.Get(r.Context(), auth.TenantID(r), chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": v})
}

func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	var req CreateRequest
	if err := httpx.DecodeJSON(r, &req, 256<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	v, err := h.store.CreateFromDashboard(r.Context(), auth.TenantID(r), req, actorName(r))
	if err != nil {
		writeError(w, err)
		return
	}
	h.record(r, "create", v.ID)
	httpx.JSON(w, http.StatusCreated, map[string]any{"data": v, "message": "تم إنشاء الطلب"})
}

func (h *Handler) Update(w http.ResponseWriter, r *http.Request) {
	var req UpdateRequest
	if err := httpx.DecodeJSON(r, &req, 256<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	v, err := h.store.Update(r.Context(), auth.TenantID(r), chi.URLParam(r, "id"), req, actorName(r))
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": v, "message": "تم حفظ تعديلات الطلب"})
}

func (h *Handler) Delete(w http.ResponseWriter, r *http.Request) {
	if !approvedOrOwner(w, r) {
		return
	}
	if err := h.store.Delete(r.Context(), auth.TenantID(r), chi.URLParam(r, "id")); err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"message": "تم حذف الطلب"})
}

// stepActor is who runs a step; when a team member runs a step that needs approval, the activity
// log records the manager whose authenticator code approved it (managerauth gate).
func (h *Handler) stepActor(w http.ResponseWriter, r *http.Request, needsPin bool) (Actor, bool) {
	c, _ := auth.ClaimsFromContext(r.Context())
	a := Actor{Name: c.Name, Member: true}
	if !needsPin {
		return a, true
	}
	if !approvedOrOwner(w, r) {
		return a, false
	}
	if c.Role != "owner" {
		a.ApprovedBy = "المدير"
		if ap, ok := auth.ApprovalFrom(r.Context()); ok && ap.ManagerName != "" {
			a.ApprovedBy = ap.ManagerName // the manager whose code approved the step
		}
	}
	return a, true
}

// mayBlock: blocking the customer with the step needs the customers' permission too.
func mayBlock(w http.ResponseWriter, r *http.Request, in ActionInput) bool {
	if in.Block && !auth.Can(r.Context(), "customers.manage") {
		auth.WriteNoPermission(w, "customers.manage")
		return false
	}
	return true
}

// Action runs one step on an order (POST /orders/{id}/actions/{action}).
func (h *Handler) Action(w http.ResponseWriter, r *http.Request) {
	action := chi.URLParam(r, "action")
	var in ActionInput
	if err := httpx.DecodeJSON(r, &in, 64<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	if !mayBlock(w, r, in) {
		return
	}
	rule, _ := RuleOf(action)
	actor, ok := h.stepActor(w, r, rule.NeedsPin)
	if !ok {
		return
	}
	v, err := h.store.RunAction(r.Context(), auth.TenantID(r), chi.URLParam(r, "id"), action, in, actor)
	if err != nil {
		writeError(w, err)
		return
	}
	h.record(r, action, v.ID)
	httpx.JSON(w, http.StatusOK, map[string]any{"data": v, "message": ActionDone[action]})
}

type bulkRequest struct {
	OrderIDs     []string    `json:"orderIds"`
	Action       string      `json:"action"`
	Payload      ActionInput `json:"payload"`
	Carrier      string      `json:"carrier"`
	CarrierLabel string      `json:"carrierLabel"`
}

func decodeBulk(w http.ResponseWriter, r *http.Request) (bulkRequest, bool) {
	var req bulkRequest
	if err := httpx.DecodeJSON(r, &req, 256<<10); err != nil || len(req.OrderIDs) == 0 {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "اختر الطلبات أولًا.", nil)
		return req, false
	}
	if len(req.OrderIDs) > 500 {
		httpx.Error(w, http.StatusBadRequest, "too_many", "اختر 500 طلب على الأكثر في المرة الواحدة.", nil)
		return req, false
	}
	return req, true
}

// BulkStatus applies one simple step to many orders (POST /orders/bulk/status).
func (h *Handler) BulkStatus(w http.ResponseWriter, r *http.Request) {
	req, ok := decodeBulk(w, r)
	if !ok {
		return
	}
	if !auth.Can(r.Context(), auth.StepPermission(req.Action)) {
		auth.WriteNoPermission(w, auth.StepPermission(req.Action))
		return
	}
	if !mayBlock(w, r, req.Payload) {
		return
	}
	actor, _ := h.stepActor(w, r, false)
	res, err := h.store.RunBulk(r.Context(), auth.TenantID(r), req.OrderIDs, req.Action, req.Payload, actor)
	if err != nil {
		writeError(w, err)
		return
	}
	h.record(r, req.Action, succeededIDs(res)...)
	httpx.JSON(w, http.StatusOK, res)
}

// BulkShip hands many orders to one carrier (POST /orders/bulk/ship).
func (h *Handler) BulkShip(w http.ResponseWriter, r *http.Request) {
	req, ok := decodeBulk(w, r)
	if !ok {
		return
	}
	actor, _ := h.stepActor(w, r, false)
	res, err := h.store.RunBulkShip(r.Context(), auth.TenantID(r), req.OrderIDs, req.Carrier, req.CarrierLabel, actor)
	if err != nil {
		writeError(w, err)
		return
	}
	h.record(r, "ship", succeededIDs(res)...)
	httpx.JSON(w, http.StatusOK, res)
}

// TransferReference records the transaction number the customer sent in a message (the merchant
// types it here), then tries to match the waiting order.
func (h *Handler) TransferReference(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Reference   string `json:"reference"`
		SenderPhone string `json:"senderPhone"`
	}
	if err := httpx.DecodeJSON(r, &req, 8<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	v, err := h.store.SubmitTransferReference(r.Context(), auth.TenantID(r), chi.URLParam(r, "id"), req.Reference, req.SenderPhone)
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": v})
}

// DisputeRefusal marks a refused order as the courier's mistake ({disputed: true}) or takes it back.
func (h *Handler) DisputeRefusal(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Disputed bool `json:"disputed"`
	}
	if err := httpx.DecodeJSON(r, &req, 1<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	actor, ok := h.stepActor(w, r, false)
	if !ok {
		return
	}
	v, err := h.store.DisputeRefusal(r.Context(), auth.TenantID(r), chi.URLParam(r, "id"), req.Disputed, actor)
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": v})
}

// AddIncoming saves a "money received" message from the merchant's phone and matches orders.
func (h *Handler) AddIncoming(w http.ResponseWriter, r *http.Request) {
	var in IncomingTransfer
	if err := httpx.DecodeJSON(r, &in, 8<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	saved, err := h.store.AddIncomingTransfer(r.Context(), auth.TenantID(r), in)
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"data": saved})
}

// ListIncoming returns the phone's transfer messages, newest first.
func (h *Handler) ListIncoming(w http.ResponseWriter, r *http.Request) {
	list, err := h.store.ListIncomingTransfers(r.Context(), auth.TenantID(r))
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": list})
}

// Resend creates the new order for a lost or damaged shipment (POST /orders/{id}/resend).
func (h *Handler) Resend(w http.ResponseWriter, r *http.Request) {
	actor, _ := h.stepActor(w, r, false)
	v, err := h.store.ResendLost(r.Context(), auth.TenantID(r), chi.URLParam(r, "id"), actor)
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"data": v, "message": "أُنشئ طلب إعادة الإرسال"})
}

// PayLink answers GET /admin/orders/{id}/pay-link with the order's payment page address.
func (h *Handler) PayLink(w http.ResponseWriter, r *http.Request) {
	link, err := h.store.PayLinkOf(r.Context(), auth.TenantID(r), chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": map[string]string{"link": link}})
}
