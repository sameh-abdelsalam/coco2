package metachannels

import (
	"context"
	"errors"
	"net/http"
	"net/url"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/db"
	"koko/services/api/internal/platform/httpx"
)

// The official ads connect (plan A1): the merchant signs in once with Facebook Login for Business
// (ConfigAds), CoCo keeps the business token sealed, and the merchant picks the ad account and the
// pixel. The pixel and token also fill Settings > tracking > Meta (source "meta"), so the server
// events already built use them; a store that does not connect keeps typing its own pixel and token.

// adsSealID binds the sealed ads token to its use, as a channel id does for channel tokens.
const adsSealID = "ads"

type adAccount struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Currency string `json:"currency"`
	Status   int    `json:"account_status"` // 1 active; others are disabled, unsettled, closed...
}

type adPixel struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

func adAccounts(ctx context.Context, token string) ([]adAccount, error) {
	var res struct {
		Data []adAccount `json:"data"`
	}
	err := graph(ctx, http.MethodGet, "/me/adaccounts", url.Values{
		"access_token": {token}, "fields": {"id,name,currency,account_status"}, "limit": {"200"},
	}, nil, &res)
	return res.Data, err
}

func adPixels(ctx context.Context, token, accountID string) ([]adPixel, error) {
	var res struct {
		Data []adPixel `json:"data"`
	}
	err := graph(ctx, http.MethodGet, "/"+url.PathEscape(accountID)+"/adspixels", url.Values{
		"access_token": {token}, "fields": {"id,name"}, "limit": {"100"},
	}, nil, &res)
	return res.Data, err
}

// connectAds stores the token; with one ad account and one pixel they are chosen at once.
func (h *Handler) connectAds(ctx context.Context, tid uuid.UUID, token string) error {
	accounts, err := adAccounts(ctx, token)
	if err != nil {
		return err
	}
	if len(accounts) == 0 {
		return errNothingFound
	}
	sealed, err := h.seal.seal(tid, adsSealID, token)
	if err != nil {
		return err
	}
	var accountID, accountName, pixelID string
	if len(accounts) == 1 {
		accountID, accountName = accounts[0].ID, accounts[0].Name
		if px, err := adPixels(ctx, token, accountID); err == nil && len(px) == 1 {
			pixelID = px[0].ID
		}
	}
	return db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `INSERT INTO meta_ad_links (tenant_id, sealed_token, ad_account_id, ad_account_name, pixel_id)
			VALUES ($1, $2, $3, $4, $5) ON CONFLICT (tenant_id) DO UPDATE SET sealed_token = EXCLUDED.sealed_token,
				ad_account_id = EXCLUDED.ad_account_id, ad_account_name = EXCLUDED.ad_account_name,
				pixel_id = EXCLUDED.pixel_id, status = 'connected', connected_at = NOW()`,
			tid, sealed, accountID, accountName, pixelID); err != nil {
			return err
		}
		return applyPixel(ctx, tx, tid, pixelID, token)
	})
}

// applyPixel writes the official pixel into Settings > tracking > Meta and turns server events on;
// an empty pixel takes back only what the connect wrote (a typed pixel is never touched).
func applyPixel(ctx context.Context, tx pgx.Tx, tid uuid.UUID, pixelID, token string) error {
	if _, err := tx.Exec(ctx, `INSERT INTO store_settings (tenant_id) VALUES ($1) ON CONFLICT DO NOTHING`, tid); err != nil {
		return err
	}
	if pixelID == "" {
		_, err := tx.Exec(ctx, `UPDATE store_settings SET tracking = jsonb_set(tracking, '{meta}',
				(tracking->'meta') - 'token' - 'source' || '{"id": "", "serverEvents": false}'::jsonb)
			WHERE tenant_id = $1 AND tracking->'meta'->>'source' = 'meta'`, tid)
		return err
	}
	_, err := tx.Exec(ctx, `UPDATE store_settings SET tracking = tracking || jsonb_build_object('serverSide', true,
			'meta', COALESCE(tracking->'meta', '{}'::jsonb) || jsonb_build_object(
				'enabled', true, 'id', $2::text, 'serverEvents', true, 'token', $3::text, 'source', 'meta'))
		WHERE tenant_id = $1`, tid, pixelID, token)
	return err
}

type adLink struct {
	token, accountID, accountName, pixelID, status string
}

// loadAdLink answers the store's link; found is false when it never connected.
func (h *Handler) loadAdLink(ctx context.Context, tid uuid.UUID) (l adLink, found bool, err error) {
	var sealed []byte
	err = db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT sealed_token, ad_account_id, ad_account_name, pixel_id, status FROM meta_ad_links`).
			Scan(&sealed, &l.accountID, &l.accountName, &l.pixelID, &l.status)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return l, false, nil
	}
	if err != nil {
		return l, false, err
	}
	l.token, err = h.seal.open(tid, adsSealID, sealed)
	return l, true, err
}

// markAdsReconnect is called when Meta refuses the token: the card then asks to connect again.
func (h *Handler) markAdsReconnect(ctx context.Context, tid uuid.UUID) {
	_ = db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE meta_ad_links SET status = 'needs_reconnect'`)
		return err
	})
}

type adsView struct {
	Connected     bool        `json:"connected"`
	Status        string      `json:"status,omitempty"`
	AdAccountID   string      `json:"adAccountId,omitempty"`
	AdAccountName string      `json:"adAccountName,omitempty"`
	PixelID       string      `json:"pixelId,omitempty"`
	Accounts      []adAccount `json:"accounts"`
	Pixels        []adPixel   `json:"pixels"`
	Ready         bool        `json:"ready"` // the platform can connect ads (server keys set)
}

// adsState answers the link with the accounts and the chosen account's pixels, read live from Meta.
func (h *Handler) adsState(w http.ResponseWriter, r *http.Request) {
	ctx, tid := r.Context(), auth.TenantID(r)
	view := adsView{Accounts: []adAccount{}, Pixels: []adPixel{}, Ready: h.ready() && h.cfg.ConfigAds != ""}
	l, found, err := h.loadAdLink(ctx, tid)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal", "تعذّر قراءة ربط الإعلانات.", nil)
		return
	}
	if !found {
		httpx.JSON(w, http.StatusOK, view)
		return
	}
	view.Connected, view.Status, view.AdAccountID, view.AdAccountName, view.PixelID = true, l.status, l.accountID, l.accountName, l.pixelID
	if l.status == "connected" {
		accounts, err := adAccounts(ctx, l.token)
		if tokenRevoked(err) {
			h.markAdsReconnect(ctx, tid)
			view.Status = "needs_reconnect"
		} else if err == nil {
			view.Accounts = accounts
			if l.accountID != "" {
				if px, err := adPixels(ctx, l.token, l.accountID); err == nil {
					view.Pixels = px
				}
			}
		}
	}
	httpx.JSON(w, http.StatusOK, view)
}

// chooseAds saves the merchant's ad account and pixel, each checked against what Meta lists.
func (h *Handler) chooseAds(w http.ResponseWriter, r *http.Request) {
	var in struct {
		AdAccountID string `json:"adAccountId"`
		PixelID     string `json:"pixelId"`
	}
	if err := httpx.DecodeJSON(r, &in, 4<<10); err != nil || in.AdAccountID == "" {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation", "اختر الحساب الإعلاني.", map[string]string{"adAccountId": "اختر الحساب الإعلاني."})
		return
	}
	ctx, tid := r.Context(), auth.TenantID(r)
	l, found, err := h.loadAdLink(ctx, tid)
	if err != nil || !found {
		httpx.Error(w, http.StatusConflict, "not_connected", "اربط حساب الإعلانات أولًا.", nil)
		return
	}
	accounts, err := adAccounts(ctx, l.token)
	if err != nil {
		if tokenRevoked(err) {
			h.markAdsReconnect(ctx, tid)
		}
		httpx.Error(w, http.StatusBadGateway, "meta_failed", "تعذّر الوصول إلى ميتا. حاول مرة أخرى.", nil)
		return
	}
	name := ""
	for _, a := range accounts {
		if a.ID == in.AdAccountID {
			name = a.Name
		}
	}
	if name == "" {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation", "الحساب الإعلاني غير متاح.", map[string]string{"adAccountId": "الحساب الإعلاني غير متاح لهذا الربط."})
		return
	}
	if in.PixelID != "" {
		pixels, err := adPixels(ctx, l.token, in.AdAccountID)
		ok := false
		for _, p := range pixels {
			ok = ok || p.ID == in.PixelID
		}
		if err != nil || !ok {
			httpx.Error(w, http.StatusUnprocessableEntity, "validation", "البكسل غير متاح.", map[string]string{"pixelId": "البكسل غير متاح لهذا الحساب الإعلاني."})
			return
		}
	}
	err = db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `UPDATE meta_ad_links SET ad_account_id = $1, ad_account_name = $2, pixel_id = $3`,
			in.AdAccountID, name, in.PixelID); err != nil {
			return err
		}
		return applyPixel(ctx, tx, tid, in.PixelID, l.token)
	})
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal", "تعذّر حفظ الاختيار.", nil)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// disconnectAds removes the link and the pixel it wrote; a typed pixel stays.
func (h *Handler) disconnectAds(w http.ResponseWriter, r *http.Request) {
	ctx, tid := r.Context(), auth.TenantID(r)
	err := db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `DELETE FROM meta_ad_links`); err != nil {
			return err
		}
		return applyPixel(ctx, tx, tid, "", "")
	})
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal", "تعذّر إلغاء الربط.", nil)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
