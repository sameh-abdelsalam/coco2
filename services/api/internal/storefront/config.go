package storefront

import (
	"coco/services/api/internal/ads"
	"encoding/json"
	"sort"
	"strings"

	"coco/services/api/internal/integrations"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/egypt"
	"coco/services/api/internal/platform/money"
	"coco/services/api/internal/pricing"
	"coco/services/api/internal/settings"
)

// Config is what a store needs to draw itself and its checkout: the store's details and style,
// the payment methods, the shipping governorates with their prices, and the deposit rule. Only
// public fields are copied from the settings (never tracking tokens or internal rules).
type Config struct {
	Store    StoreInfo       `json:"store"`
	Payments []PaymentMethod `json:"payments"`
	Shipping ShippingInfo    `json:"shipping"`
	Currency string          `json:"currency"`
	// Tracking: which pixels the store loads in the browser and which events it sends (no keys).
	Tracking ads.PublicConfig `json:"tracking"`
}

// StoreInfo is the public part of Settings > store.
type StoreInfo struct {
	Name           string            `json:"name"`
	Slug           string            `json:"slug"`
	Active         bool              `json:"active"`
	Bio            string            `json:"bio,omitempty"`
	Announcement   string            `json:"announcement,omitempty"`
	Logo           string            `json:"logo,omitempty"`
	Phone          string            `json:"phone,omitempty"`
	WhatsApp       string            `json:"whatsapp,omitempty"`
	Email          string            `json:"email,omitempty"`
	Address        string            `json:"address,omitempty"`
	Social         map[string]string `json:"social,omitempty"`
	ShippingPolicy string            `json:"shippingPolicy,omitempty"`
	ReturnPolicy   string            `json:"returnPolicy,omitempty"`
}

// PaymentMethod is an installed, enabled payment app. Accounts are the wallet numbers or
// InstaPay addresses the customer transfers to.
type PaymentMethod struct {
	ID              string          `json:"id"`
	Name            string          `json:"name"`
	PayOnDelivery   bool            `json:"payOnDelivery"`
	Accounts        []string        `json:"accounts,omitempty"`
	PrepaidDiscount float64         `json:"prepaidDiscount,omitempty"`
	ExtraFee        money.Piasters  `json:"extraFee,omitempty"`
	MaxOrderValue   *money.Piasters `json:"maxOrderValue,omitempty"`
	// Prepay is what a transfer method asks ahead (its mode, deposit rule and choice), so the store
	// shows the merchant's options; the server decides again at checkout.
	Prepay *orders.PrepaySettings `json:"prepay,omitempty"`
}

// ShippingInfo is the store's shipping method and where it ships.
type ShippingInfo struct {
	Method           string             `json:"method,omitempty"`
	FreeShippingFrom *money.Piasters    `json:"freeShippingFrom,omitempty"`
	CodFee           *money.Piasters    `json:"codFee,omitempty"`
	Governorates     []GovernorateQuote `json:"governorates"`
}

// GovernorateQuote is a governorate the store ships to, its price, the method that serves it with
// that method's free shipping and COD fee, and its separately priced areas.
type GovernorateQuote struct {
	Name             string          `json:"name"`
	Price            money.Piasters  `json:"price"`
	Method           string          `json:"method"`
	FreeShippingFrom *money.Piasters `json:"freeShippingFrom,omitempty"`
	Areas            []AreaQuote     `json:"areas,omitempty"`
}

// AreaQuote is an area priced on its own inside a governorate.
type AreaQuote struct {
	Name  string         `json:"name"`
	Price money.Piasters `json:"price"`
}

type rawStore struct {
	Active              *bool             `json:"active"`
	Name                string            `json:"name"`
	Bio                 string            `json:"bio"`
	AnnouncementEnabled bool              `json:"announcementEnabled"`
	Announcement        string            `json:"announcement"`
	ShippingPolicy      string            `json:"shippingPolicy"`
	ReturnPolicy        string            `json:"returnPolicy"`
	Logo                string            `json:"logo"`
	Phone               string            `json:"phone"`
	WhatsApp            string            `json:"whatsapp"`
	Email               string            `json:"email"`
	Address             string            `json:"address"`
	Social              map[string]string `json:"social"`
}

// offered says whether the store may show a payment app to customers: installed and enabled, and,
// for a transfer (anything but cash on delivery), with at least one wallet number or address the
// merchant filled in, so a customer is never told to transfer without knowing where (third live
// review, H-3, 2026-11-30).
func offered(a integrations.Integration) bool {
	if a.Kind != "payment" || !a.Installed || !a.Enabled {
		return false
	}
	if a.ID == CODMethod {
		return true
	}
	for _, acc := range a.Settings.Accounts {
		if strings.TrimSpace(acc) != "" {
			return true
		}
	}
	return false
}

// paymentMethods are the payment apps the store offers, cash on delivery first.
func paymentMethods(apps []integrations.Integration) []PaymentMethod {
	out := []PaymentMethod{}
	for _, a := range apps {
		if !offered(a) {
			continue
		}
		m := PaymentMethod{ID: a.ID, Name: a.Name, PayOnDelivery: a.ID == CODMethod, ExtraFee: a.Settings.ExtraFee, MaxOrderValue: a.Settings.MaxOrderValue}
		if !m.PayOnDelivery {
			m.PrepaidDiscount = a.Settings.PrepaidDiscount
			p := orders.PrepayOf(a.Settings.Prepay)
			m.Prepay = &p
			for _, acc := range a.Settings.Accounts {
				if t := strings.TrimSpace(acc); t != "" {
					m.Accounts = append(m.Accounts, t)
				}
			}
		}
		out = append(out, m)
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].PayOnDelivery && !out[j].PayOnDelivery })
	return out
}

// storeCarrier is the shipping method that serves the customer's governorate (one method per
// governorate, `integrations.ServingMethod`); nil when no governorate is chosen or none serves it.
func storeCarrier(apps []integrations.Integration, governorate string) *integrations.Integration {
	if strings.TrimSpace(governorate) == "" {
		return nil
	}
	return integrations.ServingMethod(apps, governorate)
}

func paymentApp(apps []integrations.Integration, id string) *integrations.Integration {
	for i := range apps {
		if a := &apps[i]; a.ID == id && offered(*a) {
			return a
		}
	}
	return nil
}

// shippingInfo lists every governorate the store ships to, each priced by the method that serves
// it. The top-level method, free shipping and COD fee are filled only when one method serves all.
func shippingInfo(apps []integrations.Integration) ShippingInfo {
	info := ShippingInfo{Governorates: []GovernorateQuote{}}
	methods := map[string]*integrations.Integration{}
	for _, g := range egypt.Governorates {
		carrier := storeCarrier(apps, g.Name)
		price, ok := pricing.ShippingPrice(carrier, g.Name, "")
		if !ok {
			continue
		}
		methods[carrier.ID] = carrier
		q := GovernorateQuote{Name: g.Name, Price: price, Method: carrier.Name}
		if p := carrier.Settings.Policies; p != nil {
			q.FreeShippingFrom = p.FreeShippingFrom
		}
		for _, a := range carrier.Settings.Rates[g.Name].Areas {
			if name := strings.TrimSpace(a.Name); name != "" {
				ap, _ := pricing.ShippingPrice(carrier, g.Name, name)
				q.Areas = append(q.Areas, AreaQuote{Name: name, Price: ap})
			}
		}
		info.Governorates = append(info.Governorates, q)
	}
	if len(methods) == 1 {
		for _, c := range methods {
			info.Method = c.Name
			if p := c.Settings.Policies; p != nil {
				info.FreeShippingFrom = p.FreeShippingFrom
			}
		}
	}
	// The one cash on delivery fee, from the cash on delivery app (2026-12-02).
	for _, a := range apps {
		if a.ID == CODMethod && offered(a) && a.Settings.ExtraFee > 0 {
			fee := a.Settings.ExtraFee
			info.CodFee = &fee
		}
	}
	return info
}

// accountHome is where a bare account name lives on each platform.
var accountHome = map[string]string{"facebook": "https://facebook.com/", "instagram": "https://instagram.com/", "tiktok": "https://tiktok.com/@"}

// accountLink is an account as a link: merchants write «facebook.com/yourstore» or only «@yourstore»,
// and the store page shows an icon for a full link alone.
func accountLink(platform, v string) string {
	v = strings.TrimSpace(v)
	switch {
	case v == "" || strings.Contains(v, "://"):
		return v
	case strings.ContainsAny(v, " \t"):
		return ""
	case strings.Contains(v, "/"):
		return "https://" + v
	}
	home, name := accountHome[platform], strings.TrimPrefix(v, "@")
	if home == "" || name == "" {
		return ""
	}
	return home + name
}

func buildConfig(s settings.Settings, slug, tenantName string, apps []integrations.Integration) Config {
	var st rawStore
	_ = json.Unmarshal(s.Store, &st)
	name := strings.TrimSpace(st.Name)
	if name == "" {
		name = tenantName
	}
	info := StoreInfo{Name: name, Slug: slug, Active: st.Active == nil || *st.Active, Bio: st.Bio, Logo: st.Logo, Phone: st.Phone,
		WhatsApp: st.WhatsApp, Email: st.Email, Address: st.Address, ShippingPolicy: st.ShippingPolicy, ReturnPolicy: st.ReturnPolicy}
	if st.AnnouncementEnabled {
		info.Announcement = st.Announcement
	}
	if len(st.Social) > 0 {
		info.Social = map[string]string{}
		for k, v := range st.Social {
			if link := accountLink(k, v); link != "" {
				info.Social[k] = link
			}
		}
	}
	return Config{Store: info, Payments: paymentMethods(apps), Shipping: shippingInfo(apps),
		Currency: money.Currency, Tracking: publicTracking(s.Tracking)}
}

// publicTracking is the browser side of Settings > tracking.
func publicTracking(raw json.RawMessage) ads.PublicConfig {
	cfg := ads.Config{PurchaseAt: "ordered"}
	if len(raw) > 0 {
		_ = json.Unmarshal(raw, &cfg)
	}
	if cfg.PurchaseAt == "" {
		cfg.PurchaseAt = "ordered"
	}
	return cfg.Public()
}
