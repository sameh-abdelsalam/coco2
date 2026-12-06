// Package billing is the store's yearly subscription to CoCo, paid through EasyKash (owner
// 2026-12-07: 10,000 EGP a year; EasyKash's fees are CoCo's, so the merchant pays the price only).
// The owner opens a hosted EasyKash page; EasyKash's signed callback is the only thing that marks a
// payment paid and extends the store's paid_until by one year.
package billing

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/customers"
	"koko/services/api/internal/db"
	"koko/services/api/internal/platform/httpx"
)

// YearlyPrice is the subscription price in EGP (owner 2026-12-07).
const YearlyPrice = 10000

// paymentOptions are the ways the owner picks in the dashboard (owner 2026-12-07: no installments),
// each sent to EasyKash alone so its page opens on that way: EasyKash option ids.
var paymentOptions = map[string]int{"aman": 1, "card": 2, "wallet": 4, "fawry": 5, "applepay": 31}

type Store struct{ pool *pgxpool.Pool }

func NewStore(pool *pgxpool.Pool) *Store { return &Store{pool: pool} }

// Status is what the dashboard shows: the subscription's end, if any.
type Status struct {
	PaidUntil *time.Time `json:"paidUntil"`
	Active    bool       `json:"active"`
	Price     int        `json:"price"`
}

func (s *Store) Status(ctx context.Context, tid uuid.UUID) (Status, error) {
	st := Status{Price: YearlyPrice}
	err := s.pool.QueryRow(ctx, `SELECT paid_until FROM tenants WHERE id = $1`, tid).Scan(&st.PaidUntil)
	st.Active = st.PaidUntil != nil && st.PaidUntil.After(time.Now())
	return st, err
}

// Start records a pending payment and returns its id with the owner's name and email.
func (s *Store) Start(ctx context.Context, tid, uid uuid.UUID) (id uuid.UUID, name, email string, err error) {
	err = db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `SELECT name, email FROM users WHERE tenant_id = $1 AND id = $2`, tid, uid).Scan(&name, &email); err != nil {
			return err
		}
		return tx.QueryRow(ctx, `INSERT INTO subscription_payments (tenant_id, amount) VALUES ($1, $2) RETURNING id`, tid, YearlyPrice).Scan(&id)
	})
	return
}

var errUnderpaid = errors.New("billing: amount below the price")

// MarkPaid marks a pending payment paid and adds one year to the store's subscription. A repeated
// callback for the same payment changes nothing.
func (s *Store) MarkPaid(ctx context.Context, tid, pid uuid.UUID, amount float64, ref, method string) error {
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var want float64
		err := tx.QueryRow(ctx, `SELECT amount::float8 FROM subscription_payments WHERE tenant_id = $1 AND id = $2 AND status = 'pending' FOR UPDATE`, tid, pid).Scan(&want)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil // already paid, or not ours
		}
		if err != nil {
			return err
		}
		if amount+0.005 < want {
			return errUnderpaid
		}
		if _, err := tx.Exec(ctx, `UPDATE subscription_payments SET status = 'paid', paid_at = NOW(), easykash_ref = $3, method = $4
			WHERE tenant_id = $1 AND id = $2`, tid, pid, ref, method); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `UPDATE tenants SET paid_until = GREATEST(COALESCE(paid_until, NOW()), NOW()) + INTERVAL '1 year' WHERE id = $1`, tid)
		return err
	})
}

// Handler serves the owner's subscription routes and EasyKash's callback.
type Handler struct {
	store     *Store
	ek        EasyKash
	returnURL string
	log       *slog.Logger
}

// NewHandler: returnURL is the dashboard page the payer comes back to.
func NewHandler(store *Store, ek EasyKash, returnURL string, log *slog.Logger) *Handler {
	return &Handler{store: store, ek: ek, returnURL: returnURL, log: log}
}

// OwnerRoutes mount under /api/v1/admin in the owner-only group.
func (h *Handler) OwnerRoutes(r chi.Router) {
	r.Get("/subscription", h.status)
	r.Post("/subscription/pay", h.pay)
}

// PublicRoutes: the Callback URL set in EasyKash's integration settings (signed, no login).
func (h *Handler) PublicRoutes(r chi.Router) {
	r.Post("/webhooks/easykash", h.callback)
}

func (h *Handler) status(w http.ResponseWriter, r *http.Request) {
	st, err := h.store.Status(r.Context(), auth.TenantID(r))
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, st)
}

func (h *Handler) pay(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Mobile string `json:"mobile"`
		Method string `json:"method"`
	}
	if err := httpx.DecodeJSON(r, &req, 4<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	mobile := customers.NormalizePhone(req.Mobile)
	if !customers.IsEgyptMobile(mobile) {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation", "رقم الهاتف غير صحيح.", map[string]string{"mobile": "اكتب رقم هاتف مصري صحيح."})
		return
	}
	option, ok := paymentOptions[req.Method]
	if !ok {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation", "اختر طريقة الدفع.", map[string]string{"method": "اختر طريقة الدفع."})
		return
	}
	if !h.ek.Ready() {
		httpx.Error(w, http.StatusServiceUnavailable, "not_ready", "الدفع الإلكتروني غير متاح حاليًا.", nil)
		return
	}
	c, _ := auth.ClaimsFromContext(r.Context())
	uid, err := uuid.Parse(c.UserID)
	if err != nil {
		httpx.Error(w, http.StatusUnauthorized, "unauthorized", "بيانات الجلسة غير صالحة.", nil)
		return
	}
	tid := auth.TenantID(r)
	pid, name, email, err := h.store.Start(r.Context(), tid, uid)
	if err != nil {
		httpx.Internal(w)
		return
	}
	link, err := h.ek.CreateLink(r.Context(), PayRequest{
		Amount: YearlyPrice, Currency: "EGP", PaymentOptions: []int{option}, CashExpiry: 48, Name: name, Email: email, Mobile: mobile,
		RedirectURL: h.returnURL, CustomerReference: tid.String() + "." + pid.String(),
	})
	if err != nil {
		h.log.Error("easykash link", "err", err)
		httpx.Error(w, http.StatusBadGateway, "gateway", "تعذر فتح صفحة الدفع، حاول مرة أخرى.", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]string{"url": link})
}

func (h *Handler) callback(w http.ResponseWriter, r *http.Request) {
	var c Callback
	if err := httpx.DecodeJSON(r, &c, 64<<10); err != nil || !h.ek.Ready() || h.ek.Verify(c) != nil {
		httpx.Error(w, http.StatusUnauthorized, "bad_signature", "invalid signature", nil)
		return
	}
	if c.Status != "PAID" {
		w.WriteHeader(http.StatusOK)
		return
	}
	tidS, pidS, _ := strings.Cut(c.CustomerReference, ".")
	tid, err1 := uuid.Parse(tidS)
	pid, err2 := uuid.Parse(pidS)
	amount, err3 := strconv.ParseFloat(strings.TrimSpace(c.Amount), 64)
	if err1 != nil || err2 != nil || err3 != nil {
		h.log.Warn("easykash callback: unknown reference", "ref", c.CustomerReference)
		w.WriteHeader(http.StatusOK) // signed but not ours: nothing to retry
		return
	}
	if err := h.store.MarkPaid(r.Context(), tid, pid, amount, c.EasykashRef, c.PaymentMethod); err != nil {
		h.log.Error("easykash callback", "err", err, "ref", c.CustomerReference)
		if errors.Is(err, errUnderpaid) {
			w.WriteHeader(http.StatusOK)
			return
		}
		httpx.Internal(w) // EasyKash may send again
		return
	}
	w.WriteHeader(http.StatusOK)
}
