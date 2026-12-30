package carriers

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/platform/money"
)

// ShipOrder is what a company needs from an order; the API fills it from the order engine.
type ShipOrder struct {
	ID, Number, Name, Phone, Governorate, Area, Address, Notes, Status string
	Items                                                              int
	COD                                                                money.Piasters
}

// OrderSource reads an order for shipping (set from main, so this package never imports orders).
type OrderSource func(ctx context.Context, tid uuid.UUID, orderID string) (ShipOrder, error)

// Resolver is a company that needs its own city, zone and district ids for an address.
type Resolver interface {
	Resolve(ctx context.Context, c Credentials, governorate, area string) (city, zone, district string, err error)
}

// SetOrders turns on shipment creation from an order.
func (h *Handler) SetOrders(src OrderSource) { h.orders = src }

// ShipRoutes are the order-side routes (orders.manage, like the other order steps).
func (h *Handler) ShipRoutes(r chi.Router) {
	r.Post("/carriers/{id}/shipments", h.createShipment)
	r.Get("/carriers/{id}/shipments/{tracking}/label", h.label)
	r.Post("/carriers/{id}/shipments/{tracking}/cancel", h.cancel)
	r.Get("/carrier-shipments", h.shipments)
}

// envsFor is the environments a call may use, in order. Creating a shipment is a live act, so it
// only ever uses the prod account: falling back to a test account would ship a real order under
// it (or fake the shipment) without the merchant choosing that. Reading a label, cancelling and
// polling keep the fallback, so a shipment made before this rule can still be followed.
func envsFor(c Carrier, create bool) []string {
	if create || !SupportsTestEnv(c) {
		return []string{"prod"}
	}
	return []string{"prod", "test"}
}

func (h *Handler) creds(ctx context.Context, tid uuid.UUID, id string) (Carrier, Credentials, string, error) {
	return h.credsFor(ctx, tid, id, false)
}

func (h *Handler) credsFor(ctx context.Context, tid uuid.UUID, id string, create bool) (Carrier, Credentials, string, error) {
	c, ok := h.reg.Get(id)
	if !ok {
		return nil, nil, "", errors.New("unknown carrier")
	}
	for _, env := range envsFor(c, create) {
		cr, err := h.store.Load(ctx, tid, id, env)
		if err == nil {
			return c, cr, env, nil
		}
		if !errors.Is(err, ErrReconnect) {
			// Stored credentials that cannot be read are not "no prod account": falling
			// back to the test account would ship a real order under it silently.
			return c, nil, "", err
		}
	}
	if create && SupportsTestEnv(c) {
		if _, err := h.store.Load(ctx, tid, id, "test"); err == nil {
			return c, nil, "", ErrTestOnly
		}
	}
	return c, nil, "", ErrReconnect
}

// failure answers a company error in Arabic, without any credential.
func failure(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, ErrReconnect):
		httpx.Error(w, http.StatusConflict, "reconnect_required", "اربط حسابك لدى الشركة من صفحة طرق الشحن أولًا.", nil)
	case errors.Is(err, ErrTestOnly):
		httpx.Error(w, http.StatusConflict, "test_account_only", "المربوط حساب تجربة، ولا تُنشأ منه شحنات حقيقية. اربط حساب التشغيل من صفحة طرق الشحن.", nil)
	case errors.Is(err, ErrRejected):
		msg := strings.TrimSpace(strings.TrimPrefix(err.Error(), ErrRejected.Error()+":"))
		httpx.Error(w, http.StatusUnprocessableEntity, "courier_rejected", "رفضت الشركة الطلب: "+msg, nil)
	case errors.Is(err, ErrUnsupported):
		httpx.Error(w, http.StatusUnprocessableEntity, "unsupported", "الشركة لا تتيح هذا من الربط. نفّذه من لوحة الشركة.", nil)
	default:
		slog.Warn("carrier call failed", "error", err)
		httpx.Error(w, http.StatusBadGateway, "courier_unavailable", "تعذّر الوصول إلى الشركة الآن. حاول بعد قليل.", nil)
	}
}

func (h *Handler) markIfReconnect(ctx context.Context, tid uuid.UUID, carrier, env string, err error) {
	if errors.Is(err, ErrReconnect) {
		name := carrier
		if c, ok := h.reg.Get(carrier); ok {
			name = c.Name()
		}
		_ = h.store.MarkReconnect(ctx, tid, carrier, name, env)
	}
}

func nullJSON(b []byte) any {
	if len(b) == 0 {
		return nil
	}
	return b
}

// createShipment creates the shipment at the company for an order and keeps its record and the
// cash on delivery it should bring back. The order itself moves to shipped through the normal
// "ship" step with the returned tracking number. The same order is never shipped twice.
func (h *Handler) createShipment(w http.ResponseWriter, r *http.Request) {
	if h.orders == nil {
		httpx.Error(w, http.StatusServiceUnavailable, "off", "إنشاء الشحنات غير متاح الآن.", nil)
		return
	}
	var req struct {
		OrderID string `json:"orderId"`
		// Checked: an earlier answer was lost and the merchant found no shipment at the company.
		Checked bool `json:"checked"`
	}
	if err := httpx.DecodeJSON(r, &req, 4<<10); err != nil || req.OrderID == "" {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	// Closing the page never cuts the call to the company midway: its answer would be lost.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 30*time.Second)
	defer cancel()
	tid := auth.TenantID(r)
	c, cr, env, err := h.credsFor(ctx, tid, chi.URLParam(r, "id"), true)
	if c == nil {
		httpx.Error(w, http.StatusNotFound, "not_found", "شركة الشحن غير متاحة.", nil)
		return
	}
	if err != nil {
		failure(w, err)
		return
	}
	o, err := h.orders(ctx, tid, req.OrderID)
	if err != nil {
		httpx.Error(w, http.StatusNotFound, "not_found", "الطلب غير موجود.", nil)
		return
	}
	if o.Status != "confirmed" && o.Status != "processing" {
		httpx.Error(w, http.StatusConflict, "bad_state", "تُنشأ الشحنة للطلب المؤكد أو قيد التجهيز فقط.", nil)
		return
	}
	// One creation per order at a time (2026-12-01 review), and none after a lost answer until the
	// merchant checked the company's panel: two shipments at the company are both billed (attempts.go).
	orderID := o.ID
	have, err := h.claim(ctx, tid, orderID, c.ID(), req.Checked)
	switch {
	case errors.Is(err, errShipping):
		httpx.Error(w, http.StatusConflict, "shipment_running", "شحنة هذا الطلب قيد الإنشاء الآن. انتظر لحظات ثم حاول مرة أخرى.", nil)
		return
	case errors.Is(err, errUnsure):
		h.unsure(w, have.carrier)
		return
	case err != nil:
		httpx.Internal(w)
		return
	case have.tracking != "" && have.carrier != c.ID():
		httpx.Error(w, http.StatusConflict, "already_shipped", "لهذا الطلب شحنة قائمة لدى شركة أخرى برقم "+have.tracking+"، فلا تُنشأ شحنة ثانية.", nil)
		return
	case have.tracking != "":
		httpx.JSON(w, http.StatusOK, map[string]any{"trackingNumber": have.tracking, "existing": true})
		return
	}
	// The order may have been cancelled or shipped by hand while this request waited.
	if o, err = h.orders(ctx, tid, req.OrderID); err != nil {
		err = errors.Join(errNotSent, err)
	} else if o.Status != "confirmed" && o.Status != "processing" {
		err = fmt.Errorf("%w: تغيّرت حالة الطلب، فلم تُنشأ شحنة", ErrRejected)
	}
	var sh Shipment
	if err == nil {
		sh, err = h.createAtCompany(ctx, tid, c, cr, env, o)
		if err == nil && strings.TrimSpace(sh.TrackingNumber) == "" {
			err = errNoNumber
		}
	}
	// The answer is recorded even when the browser has left meanwhile.
	save, done := context.WithTimeout(context.WithoutCancel(r.Context()), 10*time.Second)
	defer done()
	if err != nil {
		unsure := answerLost(err)
		if rerr := h.release(save, tid, orderID, unsure); rerr != nil {
			slog.Error("carrier ship attempt not released", "carrier", c.ID(), "error", rerr)
		}
		if unsure {
			slog.Warn("carrier answer lost", "carrier", c.ID(), "error", err)
			h.unsure(w, c.ID())
			return
		}
		failure(w, err)
		return
	}
	if sh.COD <= 0 {
		sh.COD = o.COD // the receivable follows what the order must collect, not the echo
	}
	if err := db.WithTenantTx(save, h.pool, tid, func(tx pgx.Tx) error {
		if err := saveShipment(save, tx, tid, c.ID(), o.ID, sh, o.COD); err != nil {
			return err
		}
		return endAttempt(save, tx, tid, o.ID)
	}); err != nil {
		// The shipment exists at the company; the tracking number is still returned to the merchant.
		slog.Error("carrier shipment not recorded", "carrier", c.ID(), "tracking", sh.TrackingNumber, "error", err)
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"trackingNumber": sh.TrackingNumber, "status": sh.Status})
}

// unsure asks the merchant to look in the panel of the company that was tried, which may not be the
// one chosen now.
func (h *Handler) unsure(w http.ResponseWriter, carrier string) {
	name := carrier
	if c, ok := h.reg.Get(carrier); ok {
		name = c.Name()
	}
	httpx.Error(w, http.StatusConflict, "shipment_unsure", "لم يصل رد "+name+" على محاولة سابقة، وقد تكون الشحنة أُنشئت عندها. افتح لوحة "+name+": إن وجدت الشحنة فاكتب رقمها في الطلب، وإن لم تجدها فأنشئ شحنة جديدة.", map[string]string{"carrier": name})
}

// createAtCompany sends one order to the company and returns its shipment.
func (h *Handler) createAtCompany(ctx context.Context, tid uuid.UUID, c Carrier, cr Credentials, env string, o ShipOrder) (Shipment, error) {
	sr := ShipmentRequest{OrderNumber: o.Number, ReceiverName: o.Name, ReceiverPhone: o.Phone, Governorate: o.Governorate, City: o.Governorate,
		Address: strings.Trim(strings.TrimSpace(o.Area+"، "+o.Address), "، "), Items: o.Items, COD: o.COD, Notes: o.Notes, Description: o.Number}
	if hook, ok := h.hookFor(tid, c.ID()); ok {
		sr.Hook = hook
	}
	if res, ok := c.(Resolver); ok {
		var err error
		sr.City, sr.Zone, sr.District, err = res.Resolve(ctx, cr, o.Governorate, o.Area)
		if err != nil {
			h.markIfReconnect(ctx, tid, c.ID(), env, err)
			if Retryable(err) { // a refusal keeps its own words for the merchant
				err = errors.Join(errNotSent, err)
			}
			return Shipment{}, err
		}
	}
	sh, err := c.Create(ctx, cr, env, sr)
	if err != nil {
		h.markIfReconnect(ctx, tid, c.ID(), env, err)
	}
	return sh, err
}

// saveShipment keeps the company's shipment and the cash on delivery it should bring back.
func saveShipment(ctx context.Context, tx pgx.Tx, tid uuid.UUID, carrier, orderID string, sh Shipment, expectedCOD money.Piasters) error {
	events, _ := json.Marshal([]Event{{At: time.Now().UTC(), Status: sh.Status}})
	var id uuid.UUID
	if err := tx.QueryRow(ctx, `INSERT INTO carrier_shipments (tenant_id, order_id, carrier, tracking_number, status, raw, cod_piasters, label, label_format, events)
			VALUES ($1, $2::uuid, $3, $4, $5, $6, $7, $8, NULLIF($9, ''), $10) RETURNING id`,
		tid, orderID, carrier, sh.TrackingNumber, string(sh.Status), nullJSON(sh.Raw), int64(sh.COD), sh.Label, sh.LabelFormat, events).Scan(&id); err != nil {
		return err
	}
	if expectedCOD <= 0 {
		return nil
	}
	_, err := tx.Exec(ctx, `INSERT INTO cod_receivables (shipment_id, tenant_id, order_id, expected_cod_piasters) VALUES ($1, $2, $3::uuid, $4)`,
		id, tid, orderID, int64(expectedCOD))
	return err
}

// label returns the company's waybill for a shipment.
func (h *Handler) label(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	tid := auth.TenantID(r)
	c, cr, env, err := h.creds(ctx, tid, chi.URLParam(r, "id"))
	if c == nil {
		httpx.Error(w, http.StatusNotFound, "not_found", "شركة الشحن غير متاحة.", nil)
		return
	}
	if err != nil {
		failure(w, err)
		return
	}
	if !h.ownsShipment(ctx, tid, c.ID(), chi.URLParam(r, "tracking"), "") {
		httpx.Error(w, http.StatusNotFound, "not_found", "الشحنة غير موجودة.", nil)
		return
	}
	pdf, format, err := c.Label(ctx, cr, env, []string{chi.URLParam(r, "tracking")})
	if err != nil {
		h.markIfReconnect(ctx, tid, c.ID(), env, err)
		failure(w, err)
		return
	}
	if len(pdf) == 0 {
		httpx.Error(w, http.StatusBadGateway, "courier_unavailable", "لم ترجع الشركة بوليصة لهذه الشحنة.", nil)
		return
	}
	if format == "url" {
		// The company issues no waybill file: say so, with its tracking page.
		httpx.Error(w, http.StatusUnprocessableEntity, "no_label_file", "الشركة لا تصدر ملف بوليصة. اطبع بوليصة CoCo Orders، وصفحة تتبع الشحنة: "+string(pdf), nil)
		return
	}
	if format == "pdf" && !bytes.HasPrefix(pdf, []byte("%PDF")) {
		httpx.Error(w, http.StatusBadGateway, "courier_unavailable", "لم ترجع الشركة بوليصة صحيحة لهذه الشحنة.", nil)
		return
	}
	// The file comes from the company: it is served as a download of its own kind, never sniffed
	// into a page on this origin.
	contentType := map[string]string{"pdf": "application/pdf", "html": "text/html; charset=utf-8", "zpl": "text/plain; charset=utf-8"}[format]
	ext := format
	if contentType == "" {
		contentType, ext = "application/octet-stream", "bin"
	}
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Disposition", "attachment; filename=label."+ext)
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(pdf)
}

// cancel cancels a shipment where the company allows it through its API.
func (h *Handler) cancel(w http.ResponseWriter, r *http.Request) {
	ctx, cancelCtx := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancelCtx()
	tid := auth.TenantID(r)
	c, cr, env, err := h.creds(ctx, tid, chi.URLParam(r, "id"))
	if c == nil {
		httpx.Error(w, http.StatusNotFound, "not_found", "شركة الشحن غير متاحة.", nil)
		return
	}
	if err == nil && !c.Capabilities().Cancel {
		err = ErrUnsupported
	}
	tracking := chi.URLParam(r, "tracking")
	if err == nil && !h.ownsShipment(ctx, tid, c.ID(), tracking, string(Created)) {
		httpx.Error(w, http.StatusConflict, "bad_state", "لا تُلغى إلا شحنة أنشئت هنا ولم تُسلّم للشركة بعد.", nil)
		return
	}
	if err == nil {
		err = c.Cancel(ctx, cr, env, tracking)
		h.markIfReconnect(ctx, tid, c.ID(), env, err)
	}
	if err != nil {
		failure(w, err)
		return
	}
	if err := db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `UPDATE carrier_shipments SET status = 'cancelled', updated_at = NOW() WHERE tenant_id = $1 AND carrier = $2 AND tracking_number = $3 AND status = 'created'`, tid, c.ID(), tracking)
		if err == nil && tag.RowsAffected() == 0 {
			err = errors.New("shipment state changed")
		}
		return err
	}); err != nil {
		httpx.Internal(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// ShipmentView is a shipment as the order page shows it.
type ShipmentView struct {
	Carrier   string    `json:"carrier"`
	Name      string    `json:"name"`
	Tracking  string    `json:"trackingNumber"`
	Status    Status    `json:"status"`
	Attempts  int       `json:"attempts"`
	Exception string    `json:"exceptionReason,omitempty"`
	Events    []Event   `json:"events"`
	CanCancel bool      `json:"canCancel"`
	Updated   time.Time `json:"updatedAt"`
}

// shipments lists an order's shipments at the companies, newest first.
func (h *Handler) shipments(w http.ResponseWriter, r *http.Request) {
	tid := auth.TenantID(r)
	out := []ShipmentView{}
	err := db.WithTenantTx(r.Context(), h.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(r.Context(), `SELECT carrier, tracking_number, status, attempts, COALESCE(exception_reason, ''), events, updated_at
			FROM carrier_shipments WHERE tenant_id = $1 AND order_id = coco_uuid($2) ORDER BY created_at DESC`, tid, r.URL.Query().Get("orderId"))
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var v ShipmentView
			var st string
			var ev []byte
			if err := rows.Scan(&v.Carrier, &v.Tracking, &st, &v.Attempts, &v.Exception, &ev, &v.Updated); err != nil {
				return err
			}
			v.Status = Status(st)
			_ = json.Unmarshal(ev, &v.Events)
			if c, ok := h.reg.Get(v.Carrier); ok {
				v.Name, v.CanCancel = c.Name(), c.Capabilities().Cancel && !v.Status.Terminal() && v.Status == Created
			}
			out = append(out, v)
		}
		return rows.Err()
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": out})
}

// ownsShipment says the store has this shipment (in the given status, when one is named), so a
// label or a cancel never reaches another shipment in the same company account.
func (h *Handler) ownsShipment(ctx context.Context, tid uuid.UUID, carrier, tracking, status string) bool {
	var ok bool
	err := db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM carrier_shipments WHERE tenant_id = $1 AND carrier = $2 AND tracking_number = $3 AND ($4 = '' OR status = $4))`,
			tid, carrier, tracking, status).Scan(&ok)
	})
	return err == nil && ok
}
