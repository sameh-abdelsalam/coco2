package storefront

import (
	"context"
	"encoding/xml"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

// Product feed (plan A1): the store's published products in the Google Merchant RSS format, which
// Meta, TikTok, Google and Snapchat catalogs all read. Public at /api/v1/feeds/{slug}.xml, always
// current (read on every request), one item per variant grouped by product.

type feedItem struct {
	ID           string `xml:"g:id"`
	GroupID      string `xml:"g:item_group_id,omitempty"`
	Title        string `xml:"g:title"`
	Description  string `xml:"g:description"`
	Link         string `xml:"g:link"`
	Image        string `xml:"g:image_link,omitempty"`
	Availability string `xml:"g:availability"`
	Price        string `xml:"g:price"`
	SalePrice    string `xml:"g:sale_price,omitempty"`
	Condition    string `xml:"g:condition"`
	Brand        string `xml:"g:brand"`
	ProductType  string `xml:"g:product_type,omitempty"`
}

type feedRSS struct {
	XMLName xml.Name `xml:"rss"`
	Version string   `xml:"version,attr"`
	G       string   `xml:"xmlns:g,attr"`
	Channel struct {
		Title string     `xml:"title"`
		Link  string     `xml:"link"`
		Items []feedItem `xml:"item"`
	} `xml:"channel"`
}

func price(p int64) string { return fmt.Sprintf("%.2f EGP", float64(p)/100) }

// Feed returns the product feed of a store; storeLink is https://host/store/<slug>.
func (s *Service) Feed(ctx context.Context, tid uuid.UUID, storeName, storeLink string) ([]byte, error) {
	page, err := s.Products(ctx, tid, ProductQuery{all: true, Page: 1}) // every product (audit A27: 10000 was cut to 24)
	if err != nil {
		return nil, err
	}
	var rss feedRSS
	rss.Version, rss.G = "2.0", "http://base.google.com/ns/1.0"
	rss.Channel.Title, rss.Channel.Link = storeName, storeLink
	for _, p := range page.Data {
		desc := strings.TrimSpace(p.Description)
		if desc == "" {
			desc = p.Name
		}
		for _, v := range p.Variants {
			it := feedItem{ID: v.ID, Title: p.Name, Description: desc, Link: storeLink + "/product/" + p.ID, Image: p.Image,
				Availability: "in stock", Condition: "new", Brand: storeName, ProductType: p.Category}
			if p.HasVariants && len(p.Variants) > 1 {
				it.GroupID, it.Title = p.ID, p.Name+" - "+v.Name
			}
			if v.Image != "" {
				it.Image = v.Image
			}
			if v.Availability == SoldOut {
				it.Availability = "out of stock"
			}
			it.Price = price(int64(v.Price))
			if v.CompareAtPrice != nil && *v.CompareAtPrice > v.Price {
				it.Price, it.SalePrice = price(int64(*v.CompareAtPrice)), price(int64(v.Price))
			}
			rss.Channel.Items = append(rss.Channel.Items, it)
		}
	}
	out, err := xml.MarshalIndent(rss, "", "  ")
	if err != nil {
		return nil, err
	}
	return append([]byte(xml.Header), out...), nil
}

// StoreBySlug finds an active store's id and name by its link name.
type StoreBySlug func(ctx context.Context, slug string) (uuid.UUID, string, error)

// FeedRoute mounts GET /feeds/{slug}.xml (no store key: the platforms read it on their own).
func (h *Handler) FeedRoute(r chi.Router, lookup StoreBySlug, storeHost string) {
	r.With(h.limit("feed", 120, 10*time.Minute)).Get("/feeds/{file}", func(w http.ResponseWriter, r *http.Request) {
		slug := strings.TrimSuffix(chi.URLParam(r, "file"), ".xml")
		tid, name, err := lookup(r.Context(), slug)
		if err != nil {
			http.Error(w, "المتجر غير موجود", http.StatusNotFound)
			return
		}
		body, err := h.svc.Feed(r.Context(), tid, name, "https://"+storeHost+"/store/"+slug)
		if err != nil {
			http.Error(w, "تعذر إنشاء ملف المنتجات", http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/xml; charset=utf-8")
		w.Header().Set("Cache-Control", "public, max-age=300")
		_, _ = w.Write(body)
	})
}
