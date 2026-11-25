package discounts

import (
	"context"
	"errors"
	"fmt"
	"math"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/platform/httpx"
)

var ErrNotFound = errors.New("كود الخصم غير موجود.")

type Discount struct {
	ID          string   `json:"id"`
	Code        string   `json:"code"`
	Type        string   `json:"type"` // percent | fixed
	Value       float64  `json:"value"`
	MinSubtotal *float64 `json:"minSubtotal,omitempty"`
	MaxUses     *int     `json:"maxUses,omitempty"`
	Used        int      `json:"used"`
	Active      bool     `json:"active"`
	StartsAt    string   `json:"startsAt,omitempty"`
	EndsAt      string   `json:"endsAt,omitempty"`
}

var stateLabels = map[string]string{
	"active":    "نشط",
	"scheduled": "مجدول",
	"expired":   "منتهي",
	"used_up":   "استُنفد",
	"stopped":   "موقوف",
}

func StateOf(d Discount, today string) string {
	if !d.Active {
		return "stopped"
	}
	if d.StartsAt != "" && d.StartsAt > today {
		return "scheduled"
	}
	if d.EndsAt != "" && d.EndsAt < today {
		return "expired"
	}
	if d.MaxUses != nil && d.Used >= *d.MaxUses {
		return "used_up"
	}
	return "active"
}

func Amount(d Discount, subtotal float64) float64 {
	var off float64
	if d.Type == "percent" {
		off = math.Round((subtotal * d.Value) / 100.0)
	} else {
		off = d.Value
	}
	if off > subtotal {
		return subtotal
	}
	return off
}

func BlockedReason(d Discount, subtotal float64, today string) string {
	st := StateOf(d, today)
	if st != "active" {
		return fmt.Sprintf("الكوبون %s %s.", d.Code, stateLabels[st])
	}
	if d.MinSubtotal != nil && subtotal < *d.MinSubtotal {
		return fmt.Sprintf("الكوبون %s للطلبات من %.0f ج.م فأكثر.", d.Code, *d.MinSubtotal)
	}
	return ""
}

type Store interface {
	List(ctx context.Context, tenantID uuid.UUID) ([]Discount, error)
	Create(ctx context.Context, tenantID uuid.UUID, d Discount) (Discount, error)
	Delete(ctx context.Context, tenantID uuid.UUID, id string) error
	FindByCode(ctx context.Context, tenantID uuid.UUID, code string) (Discount, bool)
	IncrementUse(ctx context.Context, tenantID uuid.UUID, code string)
}

type MemStore struct {
	items map[uuid.UUID][]Discount
}

func NewMemStore() *MemStore { return &MemStore{items: map[uuid.UUID][]Discount{}} }

func (m *MemStore) List(_ context.Context, tid uuid.UUID) ([]Discount, error) {
	return append([]Discount(nil), m.items[tid]...), nil
}

func (m *MemStore) Create(_ context.Context, tid uuid.UUID, d Discount) (Discount, error) {
	if d.ID == "" {
		d.ID = uuid.NewString()
	}
	d.Code = strings.ToUpper(strings.TrimSpace(d.Code))
	m.items[tid] = append(m.items[tid], d)
	return d, nil
}

func (m *MemStore) Delete(_ context.Context, tid uuid.UUID, id string) error {
	var kept []Discount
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

func (m *MemStore) FindByCode(_ context.Context, tid uuid.UUID, code string) (Discount, bool) {
	c := strings.ToUpper(strings.TrimSpace(code))
	for _, x := range m.items[tid] {
		if x.Code == c {
			return x, true
		}
	}
	return Discount{}, false
}

func (m *MemStore) IncrementUse(_ context.Context, tid uuid.UUID, code string) {
	c := strings.ToUpper(strings.TrimSpace(code))
	for i, x := range m.items[tid] {
		if x.Code == c {
			m.items[tid][i].Used++
			return
		}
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
	var req Discount
	if err := httpx.DecodeJSON(r, &req, 32<<10); err != nil || strings.TrimSpace(req.Code) == "" {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات كود الخصم غير صالحة.", nil)
		return
	}
	d, _ := h.store.Create(r.Context(), tenantFrom(r), req)
	httpx.JSON(w, http.StatusCreated, map[string]any{"data": d})
}

func (h *Handler) Delete(w http.ResponseWriter, r *http.Request) {
	if err := h.store.Delete(r.Context(), tenantFrom(r), chi.URLParam(r, "id")); errors.Is(err, ErrNotFound) {
		httpx.Error(w, http.StatusNotFound, "not_found", err.Error(), nil)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func Today() string { return time.Now().UTC().Format("2006-01-02") }
