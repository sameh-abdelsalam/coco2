// Package billing is the store's subscription to CoCo, paid through EasyKash: three plans (plans.go,
// owner 2026-12-10) after a free week; EasyKash's fees are CoCo's, so the merchant pays the price only.
// The owner opens a hosted EasyKash page; EasyKash's signed callback is the only thing that marks a
// payment paid and extends the store's paid_until by the plan's months.
package billing

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/adminnotify"
	"coco/services/api/internal/auth"
	"coco/services/api/internal/customers"
	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
	"coco/services/api/internal/notify"
	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/platform/money"
)

// DefaultPrice is the 9-month plan price in EGP (owner 2026-12-10); SUBSCRIPTION_PRICE_EGP overrides it
// (owner 2026-12-07: 5 for a real trial payment).
const DefaultPrice = 10000

// paymentOptions are the ways the owner picks in the dashboard (owner 2026-12-07: no installments),
// each sent to EasyKash alone so its page opens on that way: EasyKash option ids.
var paymentOptions = map[string]int{"aman": 1, "card": 2, "wallet": 4, "fawry": 5, "applepay": 31}

type Store struct {
	pool  *pgxpool.Pool
	price int // EGP, the 9-month plan
	// onPaid is told about every payment newly marked paid (platform admin email, owner WhatsApp).
	onPaid func(Paid)
	// onDelete removes what a deleted store keeps outside this database (its phones and payments on the CoCo Pay server).
	onDelete func(context.Context, uuid.UUID) error
}

// OnDelete is called inside the delete of a store: an error keeps the store, and the next purge tries again.
func (s *Store) OnDelete(fn func(context.Context, uuid.UUID) error) { s.onDelete = fn }

// Paid is a payment newly marked paid, with the store owner to tell.
type Paid struct {
	Store, Method, OwnerName, OwnerPhone string
	Amount                               float64
	Until                                time.Time
}

// OnPaid sets what runs after a payment is newly marked paid.
func (s *Store) OnPaid(fn func(Paid)) {
	s.onPaid = fn
}

func NewStore(pool *pgxpool.Pool, price int) *Store { return &Store{pool: pool, price: price} }

// Price is the 9-month plan's price: the one set in the platform admin panel, else the server default.
func (s *Store) Price(ctx context.Context) (int, error) {
	var p int
	err := s.pool.QueryRow(ctx, `SELECT COALESCE((SELECT subscription_price FROM platform_settings), $1)`, s.price).Scan(&p)
	return p, err
}

// Status is what the dashboard shows: the subscription's end, if any.
type Status struct {
	PaidUntil *time.Time `json:"paidUntil"`
	Active    bool       `json:"active"`
	Price     int        `json:"price"`
	Plans     []PlanView `json:"plans"`
	// Trial: the store is in its free week and never paid.
	Trial bool `json:"trial"`
	// Waiting is the store's newest payment while it is unpaid and inside its 3-hour window
	// (owner 2026-12-07); the page counts down to ExpiresAt and asks again until it ends.
	Waiting *Waiting `json:"waiting"`
}

// Waiting is a payment opened and not yet confirmed.
type Waiting struct {
	Method    string         `json:"method"`
	Amount    money.Piasters `json:"amount"`
	Mobile    string         `json:"mobile"`
	CreatedAt time.Time      `json:"createdAt"`
	ExpiresAt time.Time      `json:"expiresAt"`
}

func (s *Store) Status(ctx context.Context, tid uuid.UUID) (Status, error) {
	prices, err := s.Prices(ctx)
	if err != nil {
		return Status{}, err
	}
	st := Status{Price: prices["9m"]}
	var onTrial bool
	if err = s.pool.QueryRow(ctx, `SELECT t.paid_until, `+db.OnTrial+` FROM tenants t WHERE t.id = $1`, tid).Scan(&st.PaidUntil, &onTrial); err != nil {
		return st, err
	}
	st.Active = st.PaidUntil != nil && st.PaidUntil.After(time.Now())
	err = db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var err error
		if st.Plans, err = planViews(ctx, tx, tid, prices); err != nil {
			return err
		}
		st.Trial = st.Active && onTrial
		var w Waiting
		var status string
		// The newest payment still open in its own window, opened after the last paid one.
		err = tx.QueryRow(ctx, `SELECT status, method, amount_piasters, mobile, created_at FROM subscription_payments
			WHERE tenant_id = $1 AND method <> '' AND `+openSQL("")+` AND `+afterLastPaidSQL+` ORDER BY created_at DESC LIMIT 1`, tid).Scan(&status, &w.Method, &w.Amount, &w.Mobile, &w.CreatedAt)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		w.ExpiresAt = w.CreatedAt.Add(windowFor(w.Method))
		if err == nil && status == "pending" && time.Now().Before(w.ExpiresAt) {
			st.Waiting = &w
		}
		return err
	})
	return st, err
}

// MaxPaysPerHour: new payments a store may open in one hour (owner 2026-12-07), so repeated clicks
// cannot pile up codes at EasyKash. Every code already opened stays payable for its own window.
const MaxPaysPerHour = 5

// ErrTooManyPays: the store opened MaxPaysPerHour payments in the last hour.
var ErrTooManyPays = errors.New("billing: too many payments this hour")

// ErrNoOwnerEmail: EasyKash needs the owner's email, and the account has none.
var ErrNoOwnerEmail = errors.New("billing: owner has no email")

// Start records a pending payment for a plan at the store's price for it (a locked price when it
// has one) and returns its id, amount, the owner's name and email.
func (s *Store) Start(ctx context.Context, tid, uid uuid.UUID, planID, method, mobile string) (id uuid.UUID, amount int, name, email string, err error) {
	plan, ok := planByID(planID)
	if !ok {
		return id, 0, "", "", errNoPlan
	}
	prices, err := s.Prices(ctx)
	if err != nil {
		return
	}
	err = db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		views, err := planViews(ctx, tx, tid, prices)
		if err != nil {
			return err
		}
		for _, v := range views {
			if v.ID == plan.ID {
				amount = v.Price
			}
		}
		if err := tx.QueryRow(ctx, `SELECT COALESCE(name, ''), COALESCE(email::text, '') FROM users WHERE tenant_id = $1 AND id = $2`, tid, uid).Scan(&name, &email); err != nil {
			return err
		}
		if email == "" {
			return ErrNoOwnerEmail
		}
		// One payment opened at a time per store, so two clicks at once cannot both pass the count.
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext('pay:' || $1::text))`, tid); err != nil {
			return err
		}
		var recent int
		if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM subscription_payments WHERE tenant_id = $1 AND method <> '' AND created_at > NOW() - INTERVAL '1 hour'`, tid).Scan(&recent); err != nil {
			return err
		}
		if recent >= MaxPaysPerHour {
			return ErrTooManyPays
		}
		return tx.QueryRow(ctx, `INSERT INTO subscription_payments (tenant_id, amount_piasters, method, mobile, plan, months) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
			tid, money.Piasters(amount)*100, method, mobile, plan.ID, plan.Paid+plan.Gift).Scan(&id)
	})
	return
}

// NextToAsk claims one payment to ask EasyKash about: an unpaid one of the last 3 days, those still in
// their window first, then the newest; none is uuid.Nil. One is asked about once a minute at most, after
// its window every 10 minutes (checked_at, shared by every server and tab). Not only the newest: a
// merchant may pay an older Fawry code after opening a newer one. And not only the open ones: a card
// paid while our server was down is asked about when the owner comes back, unless the platform turned
// the store on by hand meanwhile (its months would be given twice). EasyKash's callback is the main
// path; this only catches a callback that never arrived.
func (s *Store) NextToAsk(ctx context.Context, tid uuid.UUID) (uuid.UUID, error) {
	var id uuid.UUID
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `UPDATE subscription_payments SET checked_at = NOW()
			WHERE id = (SELECT id FROM subscription_payments WHERE tenant_id = $1 AND status = 'pending' AND created_at > NOW() - INTERVAL '3 days'
				AND CASE WHEN `+openSQL("")+` THEN checked_at IS NULL OR checked_at < NOW() - INTERVAL '60 seconds'
					ELSE (checked_at IS NULL OR checked_at < NOW() - INTERVAL '10 minutes')
						AND created_at > COALESCE((SELECT MAX(paid_at) FROM subscription_payments WHERE tenant_id = $1 AND method = 'platform'), '-infinity') END
				ORDER BY (`+openSQL("")+`) DESC, created_at DESC LIMIT 1 FOR UPDATE SKIP LOCKED)
			RETURNING id`, tid).Scan(&id)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		return err
	})
	return id, err
}

// setPending changes a payment that is still unpaid.
func (s *Store) setPending(ctx context.Context, tid, pid uuid.UUID, set string) error {
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE subscription_payments SET `+set+` WHERE tenant_id = $1 AND id = $2 AND status = 'pending'`, tid, pid)
		return err
	})
}

// NotOpened marks a payment whose EasyKash page the owner never got, by having no method: the page
// does not count down to it, nor the hour's limit count it, nor the store's payments list it. It is
// kept, as EasyKash may have made it before its answer was lost: money paid on it still counts.
func (s *Store) NotOpened(ctx context.Context, tid, pid uuid.UUID) error {
	return s.setPending(ctx, tid, pid, `method = ''`)
}

var (
	errUnderpaid = errors.New("billing: amount below the price")
	errNoPayment = errors.New("billing: money for a payment that is not here")
)

// MarkPaid marks a pending payment paid and adds the plan's months to the store's subscription. A repeated
// callback for the same payment changes nothing.
func (s *Store) MarkPaid(ctx context.Context, tid, pid uuid.UUID, amount money.Piasters, ref, method string) error {
	var name, ownerName, ownerPhone string
	var until *time.Time
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var want money.Piasters
		var months int
		var status string
		err := tx.QueryRow(ctx, `SELECT amount_piasters, months, status FROM subscription_payments WHERE tenant_id = $1 AND id = $2 FOR UPDATE`, tid, pid).Scan(&want, &months, &status)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNoPayment // its store was deleted
		}
		if err != nil || status != "pending" {
			return err
		}
		if amount < want {
			return errUnderpaid
		}
		if _, err := tx.Exec(ctx, `UPDATE subscription_payments SET status = 'paid', paid_at = NOW(), easykash_ref = $3, method = $4
			WHERE tenant_id = $1 AND id = $2`, tid, pid, ref, method); err != nil {
			return err
		}
		from, err := periodStart(ctx, tx, tid)
		if err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `UPDATE tenants SET paid_until = $3::timestamptz + make_interval(months => $2), period_kind = 'paid' WHERE id = $1
			RETURNING name, paid_until`, tid, months, from).Scan(&name, &until); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE subscription_payments SET period_from = $3, period_to = $4 WHERE tenant_id = $1 AND id = $2`, tid, pid, from, until); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO platform_actions (tenant_id, action, detail, by_who) VALUES ($1, 'paid', $2, 'EasyKash')`,
			tid, fmt.Sprintf("%d ج.م، %d شهور", int64(amount)/100, months)); err != nil {
			return err
		}
		// The warnings about the old period's end are untrue now.
		if err := notify.ClearKindInTx(ctx, tx, tid, notify.KindBilling); err != nil {
			return err
		}
		// The subscription page shows the payment at once.
		if err := events.Notify(ctx, tx, tid, "subscription.changed", nil); err != nil {
			return err
		}
		// A store with no owner row still gets its payment; only the message is skipped.
		if err := tx.QueryRow(ctx, `SELECT name, COALESCE(phone, '') FROM users WHERE tenant_id = $1 AND role = 'owner' ORDER BY created_at LIMIT 1`, tid).Scan(&ownerName, &ownerPhone); err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		return nil
	})
	if err == nil && until != nil && s.onPaid != nil {
		s.onPaid(Paid{Store: name, Method: method, OwnerName: ownerName, OwnerPhone: ownerPhone, Amount: amount.EGP(), Until: *until})
	}
	return err
}

// Handler serves the owner's subscription routes and EasyKash's callback.
type Handler struct {
	store     *Store
	ek        EasyKash
	returnURL string
	log       *slog.Logger
	imagesURL string                // R2 public address: design request images must come from it
	notify    *adminnotify.Notifier // platform admin emails
}

// NewHandler: returnURL is the dashboard page the payer comes back to.
func NewHandler(store *Store, ek EasyKash, returnURL string, log *slog.Logger) *Handler {
	return &Handler{store: store, ek: ek, returnURL: returnURL, log: log}
}

// OwnerRoutes mount under /api/v1/admin in the owner-only group.
func (h *Handler) OwnerRoutes(r chi.Router) {
	r.Get("/subscription", h.status)
	r.Post("/subscription/pay", h.pay)
	r.Get("/subscription/payments", h.history)
	r.Get("/design-requests", h.designRequests)
	r.Post("/design-requests", h.createDesignRequest)
}

// PublicRoutes: the Callback URL set in EasyKash's integration settings (signed, no login).
func (h *Handler) PublicRoutes(r chi.Router) {
	r.Post("/webhooks/easykash", h.callback)
}

func (h *Handler) status(w http.ResponseWriter, r *http.Request) {
	tid := auth.TenantID(r)
	h.settle(r.Context(), tid)
	st, err := h.store.Status(r.Context(), tid)
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, st)
}

// settle asks EasyKash about the store's recent unpaid payments, so a payment whose callback never
// arrived (our server down, a signature EasyKash wrote differently) still counts once the owner
// opens the page, as on the way back from EasyKash. Failures are logged; the page still answers.
func (h *Handler) settle(ctx context.Context, tid uuid.UUID) {
	if !h.ek.Ready() {
		return
	}
	asking, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	for range 10 {
		pid, err := h.store.NextToAsk(ctx, tid)
		if err != nil {
			h.log.Error("subscription pending", "err", err)
			return
		}
		if pid == uuid.Nil {
			return
		}
		q, err := h.ek.Inquire(asking, tid.String()+"."+pid.String())
		if asking.Err() != nil && err != nil {
			// EasyKash is slow now: this one was not answered, so the next visit asks about it again.
			if err := h.store.setPending(context.WithoutCancel(ctx), tid, pid, `checked_at = NULL`); err != nil {
				h.log.Error("subscription pending", "err", err)
			}
			return
		}
		if err != nil {
			// "not attempted yet": the payer has not paid; nothing to record.
			if !strings.Contains(err.Error(), "not attempted") {
				h.log.Warn("easykash inquire", "err", err, "payment", pid)
			}
			continue
		}
		if q.Status != "PAID" && q.Status != "DELIVERED" {
			continue
		}
		amountEGP, err := parseAmount(q.Amount)
		amount := money.FromEGP(amountEGP)
		if err == nil {
			err = h.store.MarkPaid(ctx, tid, pid, amount, q.EasykashRef, q.PaymentMethod)
		}
		if err != nil {
			h.log.Error("easykash inquire mark paid", "err", err, "payment", pid)
		}
	}
}

func (h *Handler) pay(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Mobile string `json:"mobile"`
		Method string `json:"method"`
		Plan   string `json:"plan"`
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
	if _, ok := planByID(req.Plan); !ok {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation", "اختر الباقة.", map[string]string{"plan": "اختر الباقة."})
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
	pid, amount, name, email, err := h.store.Start(r.Context(), tid, uid, req.Plan, req.Method, mobile)
	if errors.Is(err, ErrNoOwnerEmail) {
		httpx.Error(w, http.StatusUnprocessableEntity, "no_email", "أضف بريدًا إلكترونيًا إلى الحساب أولًا، فهو مطلوب لفتح صفحة الدفع.", nil)
		return
	}
	if errors.Is(err, ErrTooManyPays) {
		httpx.Error(w, http.StatusTooManyRequests, "too_many_payments", "تم فتح 5 عمليات دفع خلال الساعة الأخيرة. يمكن دفع أي كود سابق خلال 3 ساعات من إنشائه، أو المحاولة بعد قليل.", nil)
		return
	}
	if err != nil {
		httpx.Internal(w)
		return
	}
	link, err := h.ek.CreateLink(r.Context(), PayRequest{
		Amount: float64(amount), Currency: "EGP", PaymentOptions: []int{option}, CashExpiry: int(CashWindow.Hours()), Name: name, Email: email, Mobile: mobile,
		RedirectURL: h.returnURL, CustomerReference: tid.String() + "." + pid.String(),
	})
	if err != nil {
		h.log.Error("easykash link", "err", err)
		if err := h.store.NotOpened(context.WithoutCancel(r.Context()), tid, pid); err != nil {
			h.log.Error("unopened payment", "err", err, "payment", pid)
		}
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
	// DELIVERED is paid too, as settle() already treats EasyKash's inquiry answer.
	if c.Status != "PAID" && c.Status != "DELIVERED" {
		w.WriteHeader(http.StatusOK)
		return
	}
	tidS, pidS, _ := strings.Cut(c.CustomerReference, ".")
	tid, err1 := uuid.Parse(tidS)
	pid, err2 := uuid.Parse(pidS)
	if err1 != nil || err2 != nil {
		h.log.Warn("easykash callback: unknown reference", "ref", c.CustomerReference)
		w.WriteHeader(http.StatusOK) // signed but not ours (another EasyKash product): nothing to retry
		return
	}
	amountEGP, err := parseAmount(c.Amount)
	amount := money.FromEGP(amountEGP)
	if err != nil {
		// Ours but unreadable: never drop a paid notice; settle() asks EasyKash again on the next visit.
		h.log.Error("easykash callback: unreadable amount", "amount", c.Amount, "ref", c.CustomerReference)
		httpx.Internal(w)
		return
	}
	if err := h.store.MarkPaid(r.Context(), tid, pid, amount, c.EasykashRef, c.PaymentMethod); err != nil {
		h.log.Error("easykash callback", "err", err, "ref", c.CustomerReference)
		if errors.Is(err, errUnderpaid) || errors.Is(err, errNoPayment) {
			w.WriteHeader(http.StatusOK)
			return
		}
		httpx.Internal(w) // EasyKash may send again
		return
	}
	w.WriteHeader(http.StatusOK)
}

// WithDesign sets the image storage address design requests may use and the admin notifier.
func (h *Handler) WithDesign(imagesURL string, notify *adminnotify.Notifier) *Handler {
	h.imagesURL, h.notify = strings.TrimRight(imagesURL, "/"), notify
	return h
}

// HistoryRow is one payment in the store's own payment log.
type HistoryRow struct {
	ID          uuid.UUID      `json:"id"`
	Amount      money.Piasters `json:"amount"`
	Status      string         `json:"status"` // paid, pending, expired
	Method      string         `json:"method"`
	EasyKashRef string         `json:"easykashRef"`
	CreatedAt   time.Time      `json:"createdAt"`
	PaidAt      *time.Time     `json:"paidAt"`
}

// History lists the store's payments, newest first (at most 50).
func (s *Store) History(ctx context.Context, tid uuid.UUID) ([]HistoryRow, error) {
	out := []HistoryRow{}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT id, amount_piasters,
				CASE WHEN status = 'paid' THEN 'paid' WHEN `+openSQL("")+` THEN 'pending' ELSE 'expired' END,
				method, easykash_ref, created_at, paid_at
			FROM subscription_payments WHERE tenant_id = $1 AND (status = 'paid' OR method <> '') ORDER BY created_at DESC LIMIT 50`, tid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var r HistoryRow
			if err := rows.Scan(&r.ID, &r.Amount, &r.Status, &r.Method, &r.EasyKashRef, &r.CreatedAt, &r.PaidAt); err != nil {
				return err
			}
			out = append(out, r)
		}
		return rows.Err()
	})
	return out, err
}

func (h *Handler) history(w http.ResponseWriter, r *http.Request) {
	list, err := h.store.History(r.Context(), auth.TenantID(r))
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": list})
}
