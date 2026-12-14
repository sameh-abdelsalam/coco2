package metachannels

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/httpx"
)

// Catalog (plan K1): the merchant picks (or CoCo makes) a catalog in the business that owns the ad
// account, and CoCo adds a scheduled feed to it pointing at the store's product feed. Meta reads the
// feed every hour, so prices, stock and images follow the store without a push per product.
// shortcut: hourly, not on each product change; push items_batch from the worker if merchants need minutes.

type metaCatalog struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

// adBusiness answers the business that owns the ad account ("" for a personal account).
func adBusiness(ctx context.Context, token, account string) (string, error) {
	var res struct {
		Business struct {
			ID string `json:"id"`
		} `json:"business"`
	}
	err := graph(ctx, http.MethodGet, "/"+url.PathEscape(account), url.Values{"access_token": {token}, "fields": {"business"}}, nil, &res)
	return res.Business.ID, err
}

func businessCatalogs(ctx context.Context, token, business string) ([]metaCatalog, error) {
	var res struct {
		Data []metaCatalog `json:"data"`
	}
	err := graph(ctx, http.MethodGet, "/"+url.PathEscape(business)+"/owned_product_catalogs", url.Values{
		"access_token": {token}, "fields": {"id,name"}, "limit": {"100"},
	}, nil, &res)
	return res.Data, err
}

type catalogView struct {
	CatalogID   string        `json:"catalogId,omitempty"`
	CatalogName string        `json:"catalogName,omitempty"`
	Catalogs    []metaCatalog `json:"catalogs"`
	FeedURL     string        `json:"feedUrl,omitempty"`
}

func (h *Handler) loadCatalog(ctx context.Context, tid uuid.UUID) (catalogID, catalogName, feedID, slug string, err error) {
	err = db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT l.catalog_id, l.catalog_name, l.feed_id, t.slug FROM meta_ad_links l JOIN tenants t ON t.id = l.tenant_id
			WHERE l.tenant_id = $1`, tid).Scan(&catalogID, &catalogName, &feedID, &slug)
	})
	return
}

func (h *Handler) feedURL(slug string) string {
	return strings.TrimRight(h.cfg.DashboardURL, "/") + "/api/v1/feeds/" + url.PathEscape(slug) + ".xml"
}

// catalogState answers the chosen catalog and the business's catalogs, read live from Meta.
func (h *Handler) catalogState(w http.ResponseWriter, r *http.Request) {
	ctx, tid := r.Context(), auth.TenantID(r)
	view := catalogView{Catalogs: []metaCatalog{}}
	l, found, err := h.loadAdLink(ctx, tid)
	if err != nil {
		httpx.Internal(w)
		return
	}
	if !found || l.status != "connected" || l.accountID == "" {
		httpx.JSON(w, http.StatusOK, view)
		return
	}
	var slug string
	if view.CatalogID, view.CatalogName, _, slug, err = h.loadCatalog(ctx, tid); err != nil {
		httpx.Internal(w)
		return
	}
	view.FeedURL = h.feedURL(slug)
	biz, err := adBusiness(ctx, l.token, l.accountID)
	if tokenRevoked(err) {
		h.markAdsReconnect(ctx, tid)
	}
	if err == nil && biz != "" {
		if list, err := businessCatalogs(ctx, l.token, biz); err == nil {
			view.Catalogs = list
		}
	}
	httpx.JSON(w, http.StatusOK, view)
}

// chooseCatalog links a catalog (an empty id makes a new one named after the store) and adds the
// hourly feed to it; a catalog linked before loses CoCo's feed first.
func (h *Handler) chooseCatalog(w http.ResponseWriter, r *http.Request) {
	var in struct {
		CatalogID string `json:"catalogId"`
	}
	if httpx.DecodeJSON(r, &in, 1<<10) != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات غير صالحة.", nil)
		return
	}
	ctx, tid := r.Context(), auth.TenantID(r)
	l, found, err := h.loadAdLink(ctx, tid)
	if err != nil || !found || l.status != "connected" || l.accountID == "" {
		httpx.Error(w, http.StatusConflict, "not_connected", "اربط حساب الإعلانات أولًا.", nil)
		return
	}
	_, _, oldFeed, slug, err := h.loadCatalog(ctx, tid)
	if err != nil {
		httpx.Internal(w)
		return
	}
	fail := func(err error) {
		if tokenRevoked(err) {
			h.markAdsReconnect(ctx, tid)
		}
		httpx.Error(w, http.StatusBadGateway, "meta_error", "تعذّر ربط الكتالوج من جهة Meta. تأكد أن حساب الإعلانات تابع لنشاط تجاري في Meta.", nil)
	}
	biz, err := adBusiness(ctx, l.token, l.accountID)
	if err == nil && biz == "" {
		httpx.Error(w, http.StatusConflict, "no_business", "حساب الإعلانات غير تابع لنشاط تجاري في Meta، والكتالوج يلزمه نشاط تجاري.", nil)
		return
	}
	if err != nil {
		fail(err)
		return
	}
	q := url.Values{"access_token": {l.token}}
	chosen := metaCatalog{ID: in.CatalogID}
	if chosen.ID == "" {
		var name string
		if err := db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
			return tx.QueryRow(ctx, `SELECT name FROM tenants WHERE id = $1`, tid).Scan(&name)
		}); err != nil {
			httpx.Internal(w)
			return
		}
		chosen.Name = name + " - CoCo Orders"
		var res struct {
			ID string `json:"id"`
		}
		if err := graph(ctx, http.MethodPost, "/"+url.PathEscape(biz)+"/owned_product_catalogs", q, map[string]any{"name": chosen.Name}, &res); err != nil {
			fail(err)
			return
		}
		chosen.ID = res.ID
	} else {
		// Only a catalog of this business, as Meta lists it.
		list, err := businessCatalogs(ctx, l.token, biz)
		if err != nil {
			fail(err)
			return
		}
		ok := false
		for _, c := range list {
			if c.ID == chosen.ID {
				chosen, ok = c, true
			}
		}
		if !ok {
			httpx.Error(w, http.StatusBadRequest, "bad_request", "الكتالوج غير موجود في هذا النشاط التجاري.", nil)
			return
		}
	}
	// The new feed is made and saved before the old one goes: deleting first left the catalog
	// with no hourly feed at all when creating the new one failed, while the page still showed
	// the old link as working.
	schedule, _ := json.Marshal(map[string]any{"interval": "HOURLY", "url": h.feedURL(slug)})
	var feed struct {
		ID string `json:"id"`
	}
	if err := graph(ctx, http.MethodPost, "/"+url.PathEscape(chosen.ID)+"/product_feeds", q, map[string]any{
		"name": "CoCo Orders", "schedule": string(schedule),
	}, &feed); err != nil {
		fail(err)
		return
	}
	// Read once now, so the merchant does not wait for the first hour; the schedule covers a failure.
	_ = graph(ctx, http.MethodPost, "/"+url.PathEscape(feed.ID)+"/uploads", q, map[string]any{"url": h.feedURL(slug)}, nil)
	if err := h.saveCatalog(ctx, tid, chosen.ID, chosen.Name, feed.ID); err != nil {
		_ = graph(ctx, http.MethodDelete, "/"+url.PathEscape(feed.ID), q, nil, nil) // not saved: do not leave it feeding
		httpx.Internal(w)
		return
	}
	if oldFeed != "" && oldFeed != feed.ID {
		_ = graph(ctx, http.MethodDelete, "/"+url.PathEscape(oldFeed), q, nil, nil) // a feed already gone is fine
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) saveCatalog(ctx context.Context, tid uuid.UUID, id, name, feed string) error {
	return db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE meta_ad_links SET catalog_id = $2, catalog_name = $3, feed_id = $4 WHERE tenant_id = $1`, tid, id, name, feed)
		return err
	})
}

// unlinkCatalog removes CoCo's feed from the catalog; the catalog and its products stay in Meta.
func (h *Handler) unlinkCatalog(w http.ResponseWriter, r *http.Request) {
	ctx, tid := r.Context(), auth.TenantID(r)
	l, found, err := h.loadAdLink(ctx, tid)
	if err != nil || !found {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if _, _, feed, _, err := h.loadCatalog(ctx, tid); err == nil && feed != "" && l.status == "connected" {
		// A feed Meta would not delete keeps reading the store hourly; clearing the record
		// anyway would lose the only handle that can remove it later.
		if err := graph(ctx, http.MethodDelete, "/"+url.PathEscape(feed), url.Values{"access_token": {l.token}}, nil, nil); err != nil {
			var ge *graphError
			if !errors.As(err, &ge) || ge.Status != http.StatusNotFound {
				httpx.Error(w, http.StatusBadGateway, "meta_error", "تعذّر إيقاف تغذية الكتالوج من جهة Meta. حاول مرة أخرى.", nil)
				return
			}
		}
	}
	if err := h.saveCatalog(ctx, tid, "", "", ""); err != nil {
		httpx.Internal(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
