package billing

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
	"coco/services/api/internal/notify"
	"coco/services/api/internal/platform/httpx"
)

// «تصميم متجرك» (owner 2026-12-07): a subscribed store sends a store it likes (a link and up to 5
// screenshots) and the platform team designs its store the same way, at no extra cost. The team
// answers from the platform admin panel; the store sees the status and the reply.

const maxDesignImages = 5

// DesignRequest is one request.
type DesignRequest struct {
	ID        uuid.UUID `json:"id"`
	StoreID   uuid.UUID `json:"storeId"`
	StoreName string    `json:"storeName,omitempty"`
	StoreSlug string    `json:"storeSlug,omitempty"`
	Link      string    `json:"link"`
	Images    []string  `json:"images"`
	Notes     string    `json:"notes"`
	Status    string    `json:"status"` // new, in_progress, done, rejected
	Reply     string    `json:"reply"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}

var errOpenRequest = errors.New("billing: a design request is already open")

// DesignRequests lists a store's requests, newest first.
func (s *Store) DesignRequests(ctx context.Context, tid uuid.UUID) ([]DesignRequest, error) {
	out := []DesignRequest{}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT id, tenant_id, link, images, notes, status, reply, created_at, updated_at
			FROM design_requests WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 20`, tid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var d DesignRequest
			if err := rows.Scan(&d.ID, &d.StoreID, &d.Link, &d.Images, &d.Notes, &d.Status, &d.Reply, &d.CreatedAt, &d.UpdatedAt); err != nil {
				return err
			}
			out = append(out, d)
		}
		return rows.Err()
	})
	return out, err
}

// CreateDesignRequest stores a request; a store has at most one open (new or in progress) at a time.
func (s *Store) CreateDesignRequest(ctx context.Context, tid uuid.UUID, link, notes string, images []string) (DesignRequest, error) {
	d := DesignRequest{StoreID: tid, Link: link, Notes: notes, Images: images, Status: "new"}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		// One open request per store, also under two requests at once.
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext('design:' || $1::text))`, tid); err != nil {
			return err
		}
		var open bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM design_requests WHERE tenant_id = $1 AND status IN ('new', 'in_progress'))`, tid).Scan(&open); err != nil {
			return err
		}
		if open {
			return errOpenRequest
		}
		if err := tx.QueryRow(ctx, `SELECT name, slug::text FROM tenants WHERE id = $1`, tid).Scan(&d.StoreName, &d.StoreSlug); err != nil {
			return err
		}
		return tx.QueryRow(ctx, `INSERT INTO design_requests (tenant_id, link, images, notes) VALUES ($1, $2, $3, $4)
			RETURNING id, created_at, updated_at`, tid, link, images, notes).Scan(&d.ID, &d.CreatedAt, &d.UpdatedAt)
	})
	return d, err
}

var designFilters = map[string]string{
	"all":         "TRUE",
	"new":         "d.status = 'new'",
	"in_progress": "d.status = 'in_progress'",
	"done":        "d.status IN ('done', 'rejected')",
}

// AllDesignRequests lists every store's requests for the panel, newest first, one page of a tab.
func (s *Store) AllDesignRequests(ctx context.Context, tab, q string, page int) ([]DesignRequest, int, error) {
	filter, ok := designFilters[tab]
	if !ok {
		filter = "TRUE"
	}
	out := []DesignRequest{}
	total := 0
	err := s.platformTx(ctx, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT d.id, d.tenant_id, t.name, t.slug::text, d.link, d.images, d.notes, d.status, d.reply,
				d.created_at, d.updated_at, COUNT(*) OVER ()
			FROM design_requests d JOIN tenants t ON t.id = d.tenant_id
			WHERE `+filter+` AND ($1 = '' OR t.name ILIKE $4 ESCAPE '\' OR t.slug::text ILIKE $4 ESCAPE '\')
			ORDER BY d.created_at DESC LIMIT $2 OFFSET $3`, q, PageSize, (page-1)*PageSize, likePattern(q))
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var d DesignRequest
			if err := rows.Scan(&d.ID, &d.StoreID, &d.StoreName, &d.StoreSlug, &d.Link, &d.Images, &d.Notes, &d.Status, &d.Reply,
				&d.CreatedAt, &d.UpdatedAt, &total); err != nil {
				return err
			}
			out = append(out, d)
		}
		return rows.Err()
	})
	return out, total, err
}

// DesignCounts are the numbers on the panel's tabs.
func (s *Store) DesignCounts(ctx context.Context) (map[string]int, error) {
	var all, fresh, working int
	err := s.platformTx(ctx, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT COUNT(*), COUNT(*) FILTER (WHERE status = 'new'), COUNT(*) FILTER (WHERE status = 'in_progress')
			FROM design_requests`).Scan(&all, &fresh, &working)
	})
	return map[string]int{"all": all, "new": fresh, "in_progress": working, "done": all - fresh - working}, err
}

// ErrNoRequest: no such design request in that store.
var ErrNoRequest = errors.New("billing: no such design request")

// designNotices is what the store's bell says for each status the panel sets.
var designNotices = map[string]string{
	"in_progress": "بدأ تنفيذ طلب تصميم المتجر",
	"done":        "تم تنفيذ طلب تصميم المتجر",
	"rejected":    "تعذّر تنفيذ طلب تصميم المتجر",
}

// AnswerDesignRequest sets a request's status and the reply the store sees, and rings the store's bell.
func (s *Store) AnswerDesignRequest(ctx context.Context, tid, id uuid.UUID, status, reply string) error {
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext('design:' || $1::text))`, tid); err != nil {
			return err
		}
		if status == "new" || status == "in_progress" {
			var other bool
			if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM design_requests WHERE tenant_id = $1 AND id <> $2 AND status IN ('new', 'in_progress'))`, tid, id).Scan(&other); err != nil {
				return err
			}
			if other {
				return errOpenRequest
			}
		}
		var was, said string
		err := tx.QueryRow(ctx, `UPDATE design_requests d SET status = $3, reply = $4, updated_at = NOW()
			FROM design_requests old WHERE d.tenant_id = $1 AND d.id = $2 AND old.id = d.id RETURNING old.status, old.reply`,
			tid, id, status, reply).Scan(&was, &said)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNoRequest
		}
		if err != nil {
			return err
		}
		if title := designNotices[status]; title != "" && (was != status || said != reply) {
			if err := notify.AddInTx(ctx, tx, tid, notify.KindDesign, title, reply, "/design/request", ""); err != nil {
				return err
			}
		}
		return events.Notify(ctx, tx, tid, "design-requests.changed", map[string]string{"id": id.String()})
	})
}

// ValidDesignStatus: the statuses the panel may set.
func ValidDesignStatus(s string) bool {
	return s == "new" || s == "in_progress" || s == "done" || s == "rejected"
}

func (h *Handler) designRequests(w http.ResponseWriter, r *http.Request) {
	list, err := h.store.DesignRequests(r.Context(), auth.TenantID(r))
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": list})
}

func (h *Handler) createDesignRequest(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Link   string   `json:"link"`
		Notes  string   `json:"notes"`
		Images []string `json:"images"`
	}
	if err := httpx.DecodeJSON(r, &req, 16<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	link := strings.TrimSpace(req.Link)
	fields := map[string]string{}
	if u, err := url.Parse(link); err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || len(link) > 500 {
		fields["link"] = "اكتب رابط متجر صحيحًا، مثل https://example.com."
	}
	if len(req.Images) < 1 || len(req.Images) > maxDesignImages {
		fields["images"] = "ارفع من صورة واحدة إلى 5 صور."
	}
	for _, img := range req.Images {
		// Only images uploaded to CoCo Orders' own storage (POST /admin/uploads/images).
		if h.imagesURL == "" || !strings.HasPrefix(img, h.imagesURL+"/") || len(img) > 500 ||
			strings.Contains(img, "..") || strings.ContainsAny(img, "?#\\") {
			fields["images"] = "ارفع الصور من هذه الصفحة."
		}
	}
	notes := strings.TrimSpace(req.Notes)
	if len([]rune(notes)) > 1000 {
		fields["notes"] = "الملاحظات 1000 حرف على الأكثر."
	}
	if len(fields) > 0 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", "راجع البيانات المطلوبة.", fields)
		return
	}
	tid := auth.TenantID(r)
	st, err := h.store.Status(r.Context(), tid)
	if err != nil {
		httpx.Internal(w)
		return
	}
	if !st.Active {
		httpx.Error(w, http.StatusForbidden, "not_subscribed", "طلب تصميم المتجر متاح للمتاجر المشتركة فقط. اشترك أولًا من «اشتراك المنصة».", nil)
		return
	}
	d, err := h.store.CreateDesignRequest(r.Context(), tid, link, notes, req.Images)
	if errors.Is(err, errOpenRequest) {
		httpx.Error(w, http.StatusConflict, "request_open", "يوجد طلب تصميم قيد التنفيذ. يمكن إرسال طلب جديد بعد انتهائه.", nil)
		return
	}
	if err != nil {
		h.log.Error("design request", "err", err)
		httpx.Internal(w)
		return
	}
	if h.notify != nil {
		h.notify.Notify("طلب تصميم متجر جديد", "المتجر: "+d.StoreName+" ("+d.StoreSlug+")", "المتجر المطلوب تقليده: "+d.Link)
	}
	httpx.JSON(w, http.StatusCreated, d)
}
