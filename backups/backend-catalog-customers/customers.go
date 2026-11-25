package customers

import (
	"context"
	"errors"
	"math"
	"net/http"
	"regexp"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/platform/httpx"
)

const PhoneError = "أدخل رقم موبايل مصري صحيح (11 رقمًا يبدأ بـ 010 أو 011 أو 012 أو 015)."

var egyptMobileRe = regexp.MustCompile(`^01[0125]\d{8}$`)

var (
	ErrNotFound    = errors.New("العميل غير موجود.")
	ErrPhoneExists = errors.New("رقم الموبايل مسجّل لعميل آخر بالفعل.")
)

func NormalizePhone(p string) string {
	p = strings.TrimSpace(p)
	p = strings.ReplaceAll(p, " ", "")
	p = strings.ReplaceAll(p, "-", "")
	if strings.HasPrefix(p, "+20") {
		p = "0" + strings.TrimPrefix(p, "+20")
	} else if strings.HasPrefix(p, "20") && len(p) == 12 {
		p = "0" + strings.TrimPrefix(p, "20")
	}
	return p
}

func IsEgyptMobile(p string) bool {
	return egyptMobileRe.MatchString(NormalizePhone(p))
}

type Customer struct {
	ID              string `json:"id"`
	Name            string `json:"name"`
	Phone           string `json:"phone"`
	AltPhone        string `json:"altPhone,omitempty"`
	HasWhatsApp     bool   `json:"hasWhatsApp"`
	Governorate     string `json:"governorate"`
	Address         string `json:"address"`
	DeliveredOrders int    `json:"deliveredOrders"`
	RefusedOrders   int    `json:"refusedOrders"`
	ReturnedOrders  int    `json:"returnedOrders,omitempty"`
	OpenOrders      int    `json:"openOrders"`
	Notes           string `json:"notes,omitempty"`
}

func DeliveryRateOf(c Customer) int {
	done := c.DeliveredOrders + c.RefusedOrders
	if done == 0 {
		return 100
	}
	return int(math.Round(float64(c.DeliveredOrders) / float64(done) * 100))
}

type Store interface {
	List(ctx context.Context, tenantID uuid.UUID) ([]Customer, error)
	Create(ctx context.Context, tenantID uuid.UUID, c Customer) (Customer, error)
	Update(ctx context.Context, tenantID uuid.UUID, id string, c Customer) (Customer, error)
	Delete(ctx context.Context, tenantID uuid.UUID, id string) error
	FindByPhone(ctx context.Context, tenantID uuid.UUID, phone string) (Customer, bool)
	RecordOutcome(ctx context.Context, tenantID uuid.UUID, phone, outcome string)
}

type MemStore struct {
	items map[uuid.UUID][]Customer
}

func NewMemStore() *MemStore { return &MemStore{items: map[uuid.UUID][]Customer{}} }

func (m *MemStore) List(_ context.Context, tid uuid.UUID) ([]Customer, error) {
	return append([]Customer(nil), m.items[tid]...), nil
}

func (m *MemStore) Create(_ context.Context, tid uuid.UUID, c Customer) (Customer, error) {
	c.Phone = NormalizePhone(c.Phone)
	for _, x := range m.items[tid] {
		if NormalizePhone(x.Phone) == c.Phone {
			return Customer{}, ErrPhoneExists
		}
	}
	if c.ID == "" {
		c.ID = uuid.NewString()
	}
	m.items[tid] = append(m.items[tid], c)
	return c, nil
}

func (m *MemStore) Update(_ context.Context, tid uuid.UUID, id string, c Customer) (Customer, error) {
	c.Phone = NormalizePhone(c.Phone)
	for i, x := range m.items[tid] {
		if x.ID == id {
			c.ID = id
			m.items[tid][i] = c
			return c, nil
		}
	}
	return Customer{}, ErrNotFound
}

func (m *MemStore) Delete(_ context.Context, tid uuid.UUID, id string) error {
	var kept []Customer
	found := false
	for _, x := range m.items[tid] {
		if x.ID == id {
			found = true
			continue
		}
		kept = append(kept, x)
	}
	if !found {
		return ErrNotFound
	}
	m.items[tid] = kept
	return nil
}

func (m *MemStore) FindByPhone(_ context.Context, tid uuid.UUID, phone string) (Customer, bool) {
	p := NormalizePhone(phone)
	for _, x := range m.items[tid] {
		if NormalizePhone(x.Phone) == p {
			return x, true
		}
	}
	return Customer{}, false
}

func (m *MemStore) RecordOutcome(_ context.Context, tid uuid.UUID, phone, outcome string) {
	p := NormalizePhone(phone)
	for i, x := range m.items[tid] {
		if NormalizePhone(x.Phone) != p {
			continue
		}
		switch outcome {
		case "delivered":
			m.items[tid][i].DeliveredOrders++
		case "refused":
			m.items[tid][i].RefusedOrders++
		case "returned":
			m.items[tid][i].ReturnedOrders++
		}
		return
	}
}

type Handler struct{ store Store }

func NewHandler(store Store) *Handler { return &Handler{store: store} }

func tenantFrom(r *http.Request) uuid.UUID {
	c, _ := auth.ClaimsFromContext(r.Context())
	id, _ := uuid.Parse(c.TenantID)
	return id
}

func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	list, _ := h.store.List(r.Context(), tenantFrom(r))
	httpx.JSON(w, http.StatusOK, map[string]any{"data": list})
}

func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	var req Customer
	if err := httpx.DecodeJSON(r, &req, 64<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات العميل غير صالحة.", nil)
		return
	}
	if !IsEgyptMobile(req.Phone) {
		httpx.Error(w, http.StatusUnprocessableEntity, "invalid_phone", PhoneError, map[string]string{"phone": PhoneError})
		return
	}
	c, err := h.store.Create(r.Context(), tenantFrom(r), req)
	if errors.Is(err, ErrPhoneExists) {
		httpx.Error(w, http.StatusConflict, "phone_exists", err.Error(), map[string]string{"phone": err.Error()})
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"data": c})
}

func (h *Handler) Delete(w http.ResponseWriter, r *http.Request) {
	if err := h.store.Delete(r.Context(), tenantFrom(r), chi.URLParam(r, "id")); errors.Is(err, ErrNotFound) {
		httpx.Error(w, http.StatusNotFound, "not_found", err.Error(), nil)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
