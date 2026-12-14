package metachannels

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math/rand/v2"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/httpx"
)

// Audiences (plan A6): the store's customers pushed to its Meta ad account as Custom Audiences, so
// the merchant can find people like those who received orders and stop paying to reach people who
// refuse them. Only SHA-256 hashes of phones leave the server. CoCo creates no ads (owner 2026-12-05).

// audienceKinds in the order the card shows them; the SQL picks each list's phones.
var audienceKinds = []struct {
	kind, name, desc, sql string
}{
	{"buyers", "CoCo - عملاء استلموا", "Customers who received at least one order (CoCo Orders)",
		`SELECT phone_digits FROM customers WHERE tenant_id = $1 AND tier IN ('trusted', 'good') AND phone_digits <> ''`},
	{"refusers", "CoCo - رافضو الاستلام", "Customers who refuse orders, to exclude (CoCo Orders)",
		`SELECT phone_digits FROM customers WHERE tenant_id = $1 AND tier IN ('risky', 'critical', 'blocked') AND phone_digits <> ''`},
	{"carts", "CoCo - سلات متروكة 30 يوما", "Cart leavers of the last 30 days (CoCo Orders)",
		`SELECT regexp_replace(phone, '[^0-9٠-٩]', '', 'g') FROM abandoned_carts
			WHERE tenant_id = $1 AND status = 'abandoned' AND last_activity > NOW() - INTERVAL '30 days'`},
}

// audienceEvery: a list is pushed again once a day; the worker looks every few minutes so a list
// switched on goes out within minutes.
const (
	audienceEvery = 24 * time.Hour
	audienceBatch = 10000 // Meta's limit per call
)

// metaPhone turns stored digits into Meta's format (country code, no plus) or "" when not a phone.
func metaPhone(d string) string {
	// Arabic-Indic digits a customer typed in a cart become Latin ones first.
	d = strings.Map(func(r rune) rune {
		if r >= '٠' && r <= '٩' {
			return '0' + (r - '٠')
		}
		return r
	}, d)
	switch {
	case strings.HasPrefix(d, "0020"):
		d = d[2:]
	case len(d) == 11 && strings.HasPrefix(d, "01"):
		d = "2" + d
	case len(d) == 10 && strings.HasPrefix(d, "1"):
		d = "20" + d // typed without the leading zero
	}
	if len(d) < 10 || len(d) > 15 {
		return ""
	}
	return d
}

func hashPhone(p string) string {
	sum := sha256.Sum256([]byte(p))
	return hex.EncodeToString(sum[:])
}

type audienceRow struct {
	Kind        string     `json:"kind"`
	Enabled     bool       `json:"enabled"`
	AudienceID  string     `json:"audienceId,omitempty"`
	LookalikeID string     `json:"lookalikeId,omitempty"`
	People      int        `json:"people"`
	SyncedAt    *time.Time `json:"syncedAt,omitempty"`
	Error       string     `json:"error,omitempty"`
}

func (h *Handler) listAudiences(w http.ResponseWriter, r *http.Request) {
	ctx, tid := r.Context(), auth.TenantID(r)
	saved := map[string]audienceRow{}
	err := db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT kind, enabled, audience_id, lookalike_id, people, synced_at, error FROM meta_audiences WHERE tenant_id = $1`, tid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var a audienceRow
			if err := rows.Scan(&a.Kind, &a.Enabled, &a.AudienceID, &a.LookalikeID, &a.People, &a.SyncedAt, &a.Error); err != nil {
				return err
			}
			saved[a.Kind] = a
		}
		return rows.Err()
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
	out := make([]audienceRow, 0, len(audienceKinds))
	for _, k := range audienceKinds {
		a, ok := saved[k.kind]
		if !ok {
			a = audienceRow{Kind: k.kind}
		}
		out = append(out, a)
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": out})
}

// setAudience switches one list on or off. On: the worker pushes it within minutes. Off: CoCo stops
// updating it; the audience stays in the merchant's ad account until they delete it there.
func (h *Handler) setAudience(w http.ResponseWriter, r *http.Request) {
	kind := chi.URLParam(r, "kind")
	known := false
	for _, k := range audienceKinds {
		known = known || k.kind == kind
	}
	var in struct {
		Enabled bool `json:"enabled"`
	}
	if !known || httpx.DecodeJSON(r, &in, 1<<10) != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات غير صالحة.", nil)
		return
	}
	ctx, tid := r.Context(), auth.TenantID(r)
	if _, found, err := h.loadAdLink(ctx, tid); err != nil || !found {
		httpx.Error(w, http.StatusConflict, "not_connected", "اربط حساب الإعلانات أولًا.", nil)
		return
	}
	err := db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		// synced_at cleared on switching on, so the worker pushes it at its next look.
		_, err := tx.Exec(ctx, `INSERT INTO meta_audiences (tenant_id, kind, enabled) VALUES ($1, $2, $3)
			ON CONFLICT (tenant_id, kind) DO UPDATE SET enabled = EXCLUDED.enabled,
				synced_at = CASE WHEN EXCLUDED.enabled THEN NULL ELSE meta_audiences.synced_at END, error = ''`, tid, kind, in.Enabled)
		return err
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// SyncAudiences pushes every switched-on list that is due, store by store. One store's failure is
// kept on its row and returned for the log; it never stops the others.
func (s *Sender) SyncAudiences(ctx context.Context) (int, []error) {
	return s.forTenants(ctx, `SELECT tenant_id FROM ads_linked_tenants WHERE audiences_due_at <= NOW()`, s.syncStoreAudiences)
}

func (s *Sender) syncStoreAudiences(ctx context.Context, tid uuid.UUID) (int, error) {
	var sealed []byte
	var account, status string
	type due struct{ kind, audienceID, lookalikeID, fingerprint string }
	var list []due
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `SELECT sealed_token, ad_account_id, status FROM meta_ad_links WHERE tenant_id = $1`, tid).
			Scan(&sealed, &account, &status); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, `SELECT kind, audience_id, lookalike_id, fingerprint FROM meta_audiences
			WHERE tenant_id = $1 AND enabled AND (synced_at IS NULL OR synced_at < $2)`, tid, time.Now().Add(-audienceEvery))
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var d due
			if err := rows.Scan(&d.kind, &d.audienceID, &d.lookalikeID, &d.fingerprint); err != nil {
				return err
			}
			list = append(list, d)
		}
		return rows.Err()
	})
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && (len(list) == 0 || account == "" || status != "connected")) {
		return 0, nil
	}
	if err != nil {
		return 0, err
	}
	token, err := s.seal.open(tid, adsSealID, sealed)
	if err != nil {
		return 0, err
	}
	n := 0
	var errs []error
	for _, d := range list {
		people, audID, lookID, fp, syncErr := s.pushAudience(ctx, tid, token, account, d.kind, d.audienceID, d.lookalikeID, d.fingerprint)
		if tokenRevoked(syncErr) {
			adsReconnect(ctx, s.pool, tid)
		}
		msg := ""
		if syncErr != nil {
			msg = audienceErrorText(syncErr, account)
			errs = append(errs, fmt.Errorf("%s: %w", d.kind, syncErr))
		} else {
			n++
		}
		// The time is set even on failure, so a broken list is tried again tomorrow, not every minute.
		if err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
			// Guarded by the account the push went to: switched mid-push, the old account's
			// audience id must not be written onto the new account's row.
			_, err := tx.Exec(ctx, `UPDATE meta_audiences SET audience_id = $3, lookalike_id = $4, people = CASE WHEN $6 = '' THEN $5 ELSE people END,
				fingerprint = CASE WHEN $6 = '' THEN $7 ELSE fingerprint END,
				synced_at = NOW(), error = $6 WHERE tenant_id = $1 AND kind = $2
				AND EXISTS (SELECT 1 FROM meta_ad_links WHERE tenant_id = $1 AND ad_account_id = $8)`,
				tid, d.kind, audID, lookID, people, msg, fp, account)
			return err
		}); err != nil {
			errs = append(errs, err)
		}
	}
	return n, errors.Join(errs...)
}

// pushAudience creates the audience once, replaces its people with the current list and, for the
// buyers, makes the lookalike once Meta accepts it (it needs at least 100 matched people).
func (s *Sender) pushAudience(ctx context.Context, tid uuid.UUID, token, account, kind, audienceID, lookalikeID, oldFP string) (int, string, string, string, error) {
	var spec = audienceKinds[0]
	for _, k := range audienceKinds {
		if k.kind == kind {
			spec = k
		}
	}
	var hashes []string
	seen := map[string]bool{}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, spec.sql, tid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var d string
			if err := rows.Scan(&d); err != nil {
				return err
			}
			if p := metaPhone(d); p != "" && !seen[p] {
				seen[p] = true
				hashes = append(hashes, hashPhone(p))
			}
		}
		return rows.Err()
	})
	if err != nil {
		return 0, audienceID, lookalikeID, oldFP, err
	}
	// The same people as the last push: nothing to send (most stores, most days).
	sorted := slices.Sorted(slices.Values(hashes))
	sum := sha256.Sum256([]byte(strings.Join(sorted, "")))
	fp := hex.EncodeToString(sum[:])
	q := url.Values{"access_token": {token}}
	fresh := audienceID == ""
	if fresh {
		var res struct {
			ID string `json:"id"`
		}
		if err := graph(ctx, http.MethodPost, "/"+url.PathEscape(account)+"/customaudiences", q, map[string]any{
			"name": spec.name, "description": spec.desc, "subtype": "CUSTOM", "customer_file_source": "USER_PROVIDED_ONLY",
		}, &res); err != nil {
			return 0, "", lookalikeID, oldFP, err
		}
		audienceID = res.ID
	}
	// An emptied list still replaces: without the call Meta keeps the old people for ever
	// (expired carts, customers who stopped refusing) while the card says zero.
	if fp != oldFP || fresh {
		session := rand.Int64N(1 << 50) // #nosec G404 -- a batch id for Meta, not a secret
		for i := 0; i < max(len(hashes), 1); i += audienceBatch {
			end := min(i+audienceBatch, len(hashes))
			data := make([][]string, 0, end-i)
			for _, h := range hashes[i:end] {
				data = append(data, []string{h})
			}
			if err := graph(ctx, http.MethodPost, "/"+url.PathEscape(audienceID)+"/usersreplace", q, map[string]any{
				"session": map[string]any{"session_id": session, "batch_seq": i/audienceBatch + 1,
					"last_batch_flag": end == len(hashes), "estimated_num_total": len(hashes)},
				"payload": map[string]any{"schema": []string{"PHONE"}, "data": data},
			}, nil); err != nil {
				return 0, audienceID, lookalikeID, oldFP, err
			}
		}
	}
	if kind == "buyers" && lookalikeID == "" && len(hashes) >= 100 {
		spec, _ := json.Marshal(map[string]any{"country": "EG", "ratio": 0.01})
		var res struct {
			ID string `json:"id"`
		}
		// A lookalike too early (Meta still matching the list) fails; it is tried again on the next push.
		if err := graph(ctx, http.MethodPost, "/"+url.PathEscape(account)+"/customaudiences", q, map[string]any{
			"name": "CoCo - شبيه العملاء 1% مصر", "subtype": "LOOKALIKE", "origin_audience_id": audienceID, "lookalike_spec": string(spec),
		}, &res); err == nil {
			lookalikeID = res.ID
		}
	}
	return len(hashes), audienceID, lookalikeID, fp, nil
}

// audienceErrorText says in the merchant's words what Meta refused.
func audienceErrorText(err error, account string) string {
	var ge *graphError
	if errors.As(err, &ge) && (ge.Subcode == 1870034 || ge.Subcode == 1870047 || strings.Contains(strings.ToLower(ge.Message), "terms")) {
		return "يلزم قبول شروط الجماهير المخصصة في Meta لهذا الحساب الإعلاني: business.facebook.com/ads/manage/customaudiences/tos/?act=" + strings.TrimPrefix(account, "act_")
	}
	if tokenRevoked(err) {
		return "انتهى ربط الإعلانات من جهة Meta. أعد الربط."
	}
	return "تعذّر تحديث القائمة في Meta، وستُعاد المحاولة غدًا."
}
