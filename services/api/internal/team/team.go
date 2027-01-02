// Package team is the store's team management (owner, 2026-11-26): the team members with their
// numbers (EM-101) and permissions (auth.Permissions), adding a member, changing their details,
// stopping them, setting a new password, and the team's performance (who created, confirmed,
// cancelled, shipped orders and confirmed transfers, from team_activity). Owner only.
package team

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
	"coco/services/api/internal/platform/egypt"
	"coco/services/api/internal/platform/httpx"
)

type Member struct {
	ID           string     `json:"id"`
	Number       string     `json:"number"`
	Name         string     `json:"name"`
	Phone        string     `json:"phone"` // sign-in mobile (owner 2026-12-08)
	Role         string     `json:"role"`
	Active       bool       `json:"active"`
	Permissions  []string   `json:"permissions"`
	LastActivity *time.Time `json:"lastActivity"`
}

// Performance is one member's work in a period, by action.
type Performance struct {
	UserID   string         `json:"userId"`
	Name     string         `json:"name"`
	Number   string         `json:"number"`
	Counts   map[string]int `json:"counts"` // create, confirm, cancel, ship, deliver, confirm_transfer, ...
	Total    int            `json:"total"`
	LastSeen *time.Time     `json:"lastSeen"`
}

type Handler struct{ pool *pgxpool.Pool }

func NewHandler(pool *pgxpool.Pool) *Handler { return &Handler{pool: pool} }

// Routes are registered inside the owner-only group.
func (h *Handler) Routes(r chi.Router) {
	r.Get("/team/permissions", h.permissions)
	r.Get("/team/members", h.list)
	r.Post("/team/members", h.create)
	r.Put("/team/members/{id}", h.update)
	r.Put("/team/members/{id}/password", h.password)
	r.Delete("/team/members/{id}", h.remove)
	r.Get("/team/performance", h.performance)
}

func (h *Handler) permissions(w http.ResponseWriter, _ *http.Request) {
	httpx.JSON(w, http.StatusOK, map[string]any{"data": auth.Permissions, "roles": auth.Roles, "defaults": auth.DefaultMemberPermissions, "needOrdersView": auth.NeedOrdersView})
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	tid := auth.TenantID(r)
	out := []Member{}
	err := db.WithTenantTx(r.Context(), h.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(r.Context(), `SELECT u.id::text, u.number, u.name, COALESCE(u.phone, ''), u.role, u.active, u.permissions,
			(SELECT MAX(at) FROM team_activity a WHERE a.tenant_id = u.tenant_id AND a.user_id = u.id)
			FROM users u WHERE u.tenant_id = $1 AND u.removed_at IS NULL ORDER BY (u.role = 'owner') DESC, u.created_at`, tid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var m Member
			if err := rows.Scan(&m.ID, &m.Number, &m.Name, &m.Phone, &m.Role, &m.Active, &m.Permissions, &m.LastActivity); err != nil {
				return err
			}
			if m.Role == "owner" {
				m.Permissions = allKeys()
			}
			out = append(out, m)
		}
		return rows.Err()
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": out})
}

func allKeys() []string {
	out := make([]string, 0, len(auth.Permissions))
	for _, p := range auth.Permissions {
		out = append(out, p.Key)
	}
	return out
}

type memberReq struct {
	Name        string   `json:"name"`
	Phone       string   `json:"phone"`
	Password    string   `json:"password"`
	Active      *bool    `json:"active"`
	Permissions []string `json:"permissions"`
}

const passwordMsg = "كلمة المرور يجب أن تكون من 8 إلى 72 حرفًا."

func (req *memberReq) check(withPassword bool) map[string]string {
	f := map[string]string{}
	if strings.TrimSpace(req.Name) == "" || len([]rune(strings.TrimSpace(req.Name))) > 100 {
		f["name"] = "اكتب اسم عضو الفريق، 100 حرف على الأكثر."
	}
	req.Phone = egypt.SignInPhone(req.Phone)
	if !egypt.IsMobile(req.Phone) {
		f["phone"] = egypt.PhoneError
	}
	if withPassword && (len(req.Password) < 8 || len(req.Password) > 72) {
		f["password"] = passwordMsg
	}
	return f
}

func phoneTaken(err error) bool {
	var pg *pgconn.PgError
	return errors.As(err, &pg) && pg.Code == "23505"
}

func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	var req memberReq
	if err := httpx.DecodeJSON(r, &req, 16<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	if f := req.check(true); len(f) > 0 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", "راجع بيانات عضو الفريق.", f)
		return
	}
	hash, err := auth.HashSecret(req.Password)
	if err != nil {
		httpx.Internal(w)
		return
	}
	perms := req.Permissions
	if perms == nil {
		perms = auth.DefaultMemberPermissions
	}
	active := true
	if req.Active != nil {
		active = *req.Active
	}
	tid := auth.TenantID(r)
	var m Member
	err = db.WithTenantTx(r.Context(), h.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(r.Context(), `INSERT INTO users (tenant_id, name, phone, password_hash, role, permissions, active)
			VALUES ($1, $2, $3, $4, 'employee', $5, $6) RETURNING id::text, number, name, phone, role, active, permissions`,
			tid, strings.TrimSpace(req.Name), req.Phone, hash, auth.ValidPermissions(perms), active).
			Scan(&m.ID, &m.Number, &m.Name, &m.Phone, &m.Role, &m.Active, &m.Permissions)
	})
	if phoneTaken(err) {
		httpx.Error(w, http.StatusConflict, "phone_exists", "رقم الموبايل مستخدم بالفعل.", map[string]string{"phone": "رقم الموبايل مستخدم بالفعل."})
		return
	}
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"data": m})
}

func (h *Handler) update(w http.ResponseWriter, r *http.Request) {
	var req memberReq
	if err := httpx.DecodeJSON(r, &req, 16<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	if f := req.check(false); len(f) > 0 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", "راجع بيانات عضو الفريق.", f)
		return
	}
	tid := auth.TenantID(r)
	id := chi.URLParam(r, "id")
	// No active field means "leave it", like permissions below.
	var active *bool
	if req.Active != nil {
		active = req.Active
	}
	// No permissions field means "leave them", not "take them all away".
	var perms []string
	if req.Permissions != nil {
		perms = auth.ValidPermissions(req.Permissions)
	}
	var role string
	err := db.WithTenantTx(r.Context(), h.pool, tid, func(tx pgx.Tx) error {
		// The owner's own row keeps the owner's rights and sign-in mobile: only the name changes.
		return tx.QueryRow(r.Context(), `UPDATE users SET name = $3, phone = CASE WHEN role = 'owner' THEN phone ELSE $4 END,
			active = CASE WHEN role = 'owner' THEN true WHEN $5::boolean IS NULL THEN active ELSE $5 END,
			permissions = CASE WHEN role = 'owner' OR $6::text[] IS NULL THEN permissions ELSE $6 END
			WHERE tenant_id = $1 AND id = coco_uuid($2) AND removed_at IS NULL RETURNING role`,
			tid, id, strings.TrimSpace(req.Name), req.Phone, active, perms).Scan(&role)
	})
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		httpx.Error(w, http.StatusNotFound, "not_found", "عضو الفريق غير موجود.", nil)
	case phoneTaken(err):
		httpx.Error(w, http.StatusConflict, "phone_exists", "رقم الموبايل مستخدم بالفعل.", map[string]string{"phone": "رقم الموبايل مستخدم بالفعل."})
	case err != nil:
		httpx.Internal(w)
	default:
		recheckStreams(tid)
		w.WriteHeader(http.StatusNoContent)
	}
}

// recheckStreams makes every open dashboard of the store reconnect its live stream: a stream keeps
// the permissions it opened with, so a stopped or narrowed member would go on receiving events.
func recheckStreams(tid uuid.UUID) { events.Publish(tid, events.StoreStatus, nil) }

// password sets a member's password. Never the owner's: that needs the current one or a code
// (auth.ChangePassword), or an owner's open session would be enough to take the store.
func (h *Handler) password(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Password string `json:"password"`
	}
	if err := httpx.DecodeJSON(r, &req, 4<<10); err != nil || (len(req.Password) < 8 || len(req.Password) > 72) {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", passwordMsg, map[string]string{"password": passwordMsg})
		return
	}
	hash, err := auth.HashSecret(req.Password)
	if err != nil {
		httpx.Internal(w)
		return
	}
	var n int64
	err = db.WithTenantTx(r.Context(), h.pool, auth.TenantID(r), func(tx pgx.Tx) error {
		tag, err := tx.Exec(r.Context(), `UPDATE users SET password_hash = $3, password_changed_at = NOW() WHERE tenant_id = $1 AND id = coco_uuid($2) AND role <> 'owner' AND removed_at IS NULL`, auth.TenantID(r), chi.URLParam(r, "id"), hash)
		n = tag.RowsAffected()
		return err
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
	if n == 0 {
		httpx.Error(w, http.StatusNotFound, "not_found", "عضو الفريق غير موجود، أو هو مالك المتجر.", nil)
		return
	}
	recheckStreams(auth.TenantID(r))
	w.WriteHeader(http.StatusNoContent)
}

// remove takes a member off the team for good (review G-6): signed out of every action, hidden from
// the list, the mobile freed. The row stays for the logs that name the member. Never the owner.
func (h *Handler) remove(w http.ResponseWriter, r *http.Request) {
	var n int64
	err := db.WithTenantTx(r.Context(), h.pool, auth.TenantID(r), func(tx pgx.Tx) error {
		tag, err := tx.Exec(r.Context(), `UPDATE users SET removed_at = NOW(), active = false,
			phone = NULL, email = NULL
			WHERE tenant_id = $1 AND id = coco_uuid($2) AND role <> 'owner' AND removed_at IS NULL`, auth.TenantID(r), chi.URLParam(r, "id"))
		n = tag.RowsAffected()
		return err
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
	if n == 0 {
		httpx.Error(w, http.StatusNotFound, "not_found", "عضو الفريق غير موجود، أو هو مالك المتجر.", nil)
		return
	}
	recheckStreams(auth.TenantID(r))
	w.WriteHeader(http.StatusNoContent)
}

// performance counts each member's actions between from and to (YYYY-MM-DD, Cairo days; default
// the last 30 days).
func (h *Handler) performance(w http.ResponseWriter, r *http.Request) {
	loc := egypt.Cairo
	now := time.Now().In(loc)
	day := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, loc)
	from := day.AddDate(0, 0, -30)
	to := day.AddDate(0, 0, 1).Add(-time.Nanosecond)
	if v := r.URL.Query().Get("from"); v != "" {
		t, err := time.ParseInLocation("2006-01-02", v, loc)
		if err != nil {
			httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", "تاريخ البداية غير صحيح.", nil)
			return
		}
		from = t
	}
	if v := r.URL.Query().Get("to"); v != "" {
		t, err := time.ParseInLocation("2006-01-02", v, loc)
		if err != nil {
			httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", "تاريخ النهاية غير صحيح.", nil)
			return
		}
		to = t.AddDate(0, 0, 1).Add(-time.Nanosecond)
	}
	if to.Before(from) || to.Sub(from) > 366*24*time.Hour {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", "اختر فترة صحيحة لا تزيد عن سنة.", nil)
		return
	}
	tid := auth.TenantID(r)
	byUser := map[string]*Performance{}
	order := []string{}
	err := db.WithTenantTx(r.Context(), h.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(r.Context(), `SELECT u.id::text, u.name, u.number, a.action, COUNT(a.id), MAX(a.at)
			FROM users u LEFT JOIN team_activity a ON a.tenant_id = u.tenant_id AND a.user_id = u.id AND a.at BETWEEN $2 AND $3
			WHERE u.tenant_id = $1 AND (u.removed_at IS NULL OR a.id IS NOT NULL) GROUP BY u.id, u.name, u.number, a.action ORDER BY u.created_at`, tid, from, to)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var uid, name, number string
			var action *string
			var n int
			var last *time.Time
			if err := rows.Scan(&uid, &name, &number, &action, &n, &last); err != nil {
				return err
			}
			p, ok := byUser[uid]
			if !ok {
				p = &Performance{UserID: uid, Name: name, Number: number, Counts: map[string]int{}}
				byUser[uid] = p
				order = append(order, uid)
			}
			if action != nil {
				p.Counts[*action] += n
				p.Total += n
				if last != nil && (p.LastSeen == nil || last.After(*p.LastSeen)) {
					p.LastSeen = last
				}
			}
		}
		return rows.Err()
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
	out := make([]Performance, 0, len(order))
	for _, uid := range order {
		out = append(out, *byUser[uid])
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": out, "from": from.Format("2006-01-02"), "to": to.Format("2006-01-02")})
}
