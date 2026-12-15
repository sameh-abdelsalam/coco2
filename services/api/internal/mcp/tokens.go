// Package mcp is CoCo Orders' MCP server (storefront plan S3c, owner 2026-11-29): the merchant connects
// the AI tool they already use, and asks it in plain words to change the store's look. The tools
// read the theme contract, the store's design and its products and categories, check templates and
// save a checked design. Prices, stock, orders, customers and money have no tool.
package mcp

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/platform/httpx"
)

// Token is a connected AI tool (the token itself is shown once, when it is made).
type Token struct {
	ID         string     `json:"id"`
	Name       string     `json:"name"`
	TokenEnd   string     `json:"tokenEnd"`
	Token      string     `json:"token,omitempty"`
	CreatedAt  time.Time  `json:"createdAt"`
	LastUsedAt *time.Time `json:"lastUsedAt,omitempty"`
	// CanPublish false: the tool prepares drafts and previews; only the merchant publishes.
	CanPublish bool `json:"canPublish"`
}

const (
	// maxTokens bounds the tools connected to one store.
	maxTokens = 10
	// idleAfter: a token nobody used for this long stops by itself, so a forgotten one never stays
	// open; a tool in use is never asked to connect again.
	idleAfter = "90 days"
)

func hashToken(t string) []byte { h := sha256.Sum256([]byte(t)); return h[:] }

// Tokens keeps the AI tool tokens.
type Tokens struct{ pool *pgxpool.Pool }

func NewTokens(pool *pgxpool.Pool) *Tokens { return &Tokens{pool: pool} }

// ErrUnknownToken is a token no store answers to; any other lookup error is the platform failing,
// and the caller answers the two differently (401 and 500).
var ErrUnknownToken = errors.New("unknown token")

// ErrNotSubscribed: the AI tool is part of the yearly subscription (owner 2026-12-07); a store
// without an active one cannot connect a tool or use one it connected before.
var ErrNotSubscribed = errors.New("store not subscribed")

const notSubscribedMsg = "ربط أداة الذكاء الاصطناعي متاح للمتاجر المشتركة فقط. اشترك أولًا من «اشتراك المنصة»."

// Tenant is the store a token opens and whether it may publish (and marks it used).
func (s *Tokens) Tenant(ctx context.Context, token string) (uuid.UUID, bool, error) {
	var tid uuid.UUID
	var active, canPublish bool
	err := s.pool.QueryRow(ctx, `UPDATE ai_tool_tokens a SET last_used_at = NOW() FROM tenants t
		WHERE a.token_hash = $1 AND t.id = a.tenant_id AND COALESCE(a.last_used_at, a.created_at) > NOW() - $2::interval
		RETURNING a.tenant_id, a.can_publish, COALESCE(t.paid_until > NOW() AND t.status NOT IN ('suspended', 'blocked'), FALSE)`, hashToken(token), idleAfter).Scan(&tid, &canPublish, &active)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, false, ErrUnknownToken
	}
	if err == nil && !active {
		return uuid.Nil, false, ErrNotSubscribed
	}
	return tid, canPublish, err
}

func (s *Tokens) subscribed(ctx context.Context, tid uuid.UUID) (bool, error) {
	var active bool
	err := s.pool.QueryRow(ctx, `SELECT COALESCE(paid_until > NOW() AND status NOT IN ('suspended', 'blocked'), FALSE) FROM tenants WHERE id = $1`, tid).Scan(&active)
	return active, err
}

// AdminRoutes (owner): GET/POST /ai-tools, DELETE /ai-tools/{id}.
func (s *Tokens) AdminRoutes(r chi.Router) {
	r.Get("/ai-tools", func(w http.ResponseWriter, r *http.Request) {
		rows, err := s.pool.Query(r.Context(), `SELECT id::text, name, token_end, created_at, last_used_at, can_publish FROM ai_tool_tokens
			WHERE tenant_id = $1 AND COALESCE(last_used_at, created_at) > NOW() - $2::interval ORDER BY created_at`, auth.TenantID(r), idleAfter)
		if err != nil {
			httpx.Internal(w)
			return
		}
		defer rows.Close()
		out := []Token{}
		for rows.Next() {
			var t Token
			if err := rows.Scan(&t.ID, &t.Name, &t.TokenEnd, &t.CreatedAt, &t.LastUsedAt, &t.CanPublish); err != nil {
				httpx.Internal(w)
				return
			}
			out = append(out, t)
		}
		if err := rows.Err(); err != nil { // a broken read must not be answered as a complete list
			httpx.Internal(w)
			return
		}
		httpx.JSON(w, http.StatusOK, map[string]any{"data": out})
	})
	r.Post("/ai-tools", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Name       string `json:"name"`
			CanPublish *bool  `json:"canPublish"`
		}
		if err := httpx.DecodeJSON(r, &req, 4<<10); err != nil || strings.TrimSpace(req.Name) == "" || len([]rune(req.Name)) > 60 {
			httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "اكتب اسم الأداة.", map[string]string{"name": "اكتب اسم الأداة، مثل: ChatGPT."})
			return
		}
		if active, err := s.subscribed(r.Context(), auth.TenantID(r)); err != nil {
			httpx.Internal(w)
			return
		} else if !active {
			httpx.Error(w, http.StatusForbidden, "not_subscribed", notSubscribedMsg, nil)
			return
		}
		b := make([]byte, 24)
		if _, err := rand.Read(b); err != nil {
			httpx.Internal(w)
			return
		}
		token := "coco_ai_" + hex.EncodeToString(b)
		t := Token{Name: strings.TrimSpace(req.Name), Token: token, TokenEnd: token[len(token)-4:], CanPublish: req.CanPublish == nil || *req.CanPublish}
		// Tokens idle too long are dead already; they go now, so they never count against the store.
		if _, err := s.pool.Exec(r.Context(), `DELETE FROM ai_tool_tokens WHERE tenant_id = $1 AND COALESCE(last_used_at, created_at) <= NOW() - $2::interval`, auth.TenantID(r), idleAfter); err != nil {
			httpx.Internal(w)
			return
		}
		err := s.pool.QueryRow(r.Context(), `INSERT INTO ai_tool_tokens (tenant_id, name, token_hash, token_end, can_publish)
			SELECT $1, $2, $3, $4, $5 WHERE (SELECT COUNT(*) FROM ai_tool_tokens WHERE tenant_id = $1) < $6 RETURNING id::text, created_at`,
			auth.TenantID(r), t.Name, hashToken(token), t.TokenEnd, t.CanPublish, maxTokens).Scan(&t.ID, &t.CreatedAt)
		if errors.Is(err, pgx.ErrNoRows) {
			httpx.Error(w, http.StatusUnprocessableEntity, "too_many", "وصل عدد الأدوات المربوطة إلى الحد الأقصى (10). ألغِ ربط أداة لا تستخدمها أولًا.", nil)
			return
		}
		if err != nil {
			httpx.Internal(w)
			return
		}
		httpx.JSON(w, http.StatusCreated, map[string]any{"data": t})
	})
	r.Delete("/ai-tools/{id}", func(w http.ResponseWriter, r *http.Request) {
		tag, err := s.pool.Exec(r.Context(), `DELETE FROM ai_tool_tokens WHERE tenant_id = $1 AND id = coco_uuid($2)`, auth.TenantID(r), chi.URLParam(r, "id"))
		if err != nil {
			httpx.Internal(w)
			return
		}
		if tag.RowsAffected() == 0 {
			httpx.Error(w, http.StatusNotFound, "not_found", "الأداة غير موجودة.", nil)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
}
