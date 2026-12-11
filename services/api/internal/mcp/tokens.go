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
	"coco/services/api/internal/db"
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
}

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

// ErrServiceOff: the platform turned the AI tools off for this store (owner 2026-12-11).
var ErrServiceOff = errors.New("ai tools turned off by the platform")

const notSubscribedMsg = "ربط أداة الذكاء الاصطناعي متاح للمتاجر المشتركة فقط. اشترك أولًا من «اشتراك المنصة»."

// Tenant is the store a token opens (and marks it used).
func (s *Tokens) Tenant(ctx context.Context, token string) (uuid.UUID, error) {
	var tid uuid.UUID
	var active bool
	err := s.pool.QueryRow(ctx, `UPDATE ai_tool_tokens a SET last_used_at = NOW() FROM tenants t
		WHERE a.token_hash = $1 AND t.id = a.tenant_id RETURNING a.tenant_id, COALESCE(t.paid_until > NOW(), FALSE)`, hashToken(token)).Scan(&tid, &active)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, ErrUnknownToken
	}
	if err == nil && !active {
		return uuid.Nil, ErrNotSubscribed
	}
	if err == nil && db.ServiceOff(ctx, s.pool, tid, db.ServiceAI) {
		return uuid.Nil, ErrServiceOff
	}
	return tid, err
}

func (s *Tokens) subscribed(ctx context.Context, tid uuid.UUID) (bool, error) {
	var active bool
	err := s.pool.QueryRow(ctx, `SELECT COALESCE(paid_until > NOW(), FALSE) FROM tenants WHERE id = $1`, tid).Scan(&active)
	return active, err
}

// AdminRoutes (owner): GET/POST /ai-tools, DELETE /ai-tools/{id}.
func (s *Tokens) AdminRoutes(r chi.Router) {
	r.Get("/ai-tools", func(w http.ResponseWriter, r *http.Request) {
		rows, err := s.pool.Query(r.Context(), `SELECT id::text, name, token_end, created_at, last_used_at FROM ai_tool_tokens WHERE tenant_id = $1 ORDER BY created_at`, auth.TenantID(r))
		if err != nil {
			httpx.Internal(w)
			return
		}
		defer rows.Close()
		out := []Token{}
		for rows.Next() {
			var t Token
			if err := rows.Scan(&t.ID, &t.Name, &t.TokenEnd, &t.CreatedAt, &t.LastUsedAt); err != nil {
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
			Name string `json:"name"`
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
		t := Token{Name: strings.TrimSpace(req.Name), Token: token, TokenEnd: token[len(token)-4:]}
		if err := s.pool.QueryRow(r.Context(), `INSERT INTO ai_tool_tokens (tenant_id, name, token_hash, token_end) VALUES ($1, $2, $3, $4) RETURNING id::text, created_at`,
			auth.TenantID(r), t.Name, hashToken(token), t.TokenEnd).Scan(&t.ID, &t.CreatedAt); err != nil {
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
