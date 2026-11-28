package storefront

import (
	"strings"

	"koko/services/api/internal/orders"
)

// Attribution is where a visit came from, as the store reads it from the landing page address and
// the browser (plan PLAN_carts_ads_2026-11-28, A1). It is kept on the cart and saved on the order,
// so every order and abandoned cart knows its ad platform, campaign and click.
type Attribution struct {
	Source   string `json:"source,omitempty"`   // utm_source
	Medium   string `json:"medium,omitempty"`   // utm_medium
	Campaign string `json:"campaign,omitempty"` // utm_campaign
	Content  string `json:"content,omitempty"`  // utm_content (the ad)
	Term     string `json:"term,omitempty"`     // utm_term (the audience or keyword)
	// Click ids of each platform.
	Fbclid string `json:"fbclid,omitempty"`
	Ttclid string `json:"ttclid,omitempty"`
	Gclid  string `json:"gclid,omitempty"`
	Sccid  string `json:"sccid,omitempty"`
	// Browser ids the platforms set (they let server events match the browser's).
	Fbp string `json:"fbp,omitempty"`
	Fbc string `json:"fbc,omitempty"`
	Ttp string `json:"ttp,omitempty"`
	// GA4 client id (from the _ga cookie).
	GaClientID  string `json:"gaClientId,omitempty"`
	LandingPage string `json:"landingPage,omitempty"`
	Referrer    string `json:"referrer,omitempty"`
}

// Clean trims every field and caps its length, so a store can never save oversized values.
func (a Attribution) Clean() Attribution {
	cut := func(s string, n int) string {
		s = strings.TrimSpace(s)
		if r := []rune(s); len(r) > n {
			return string(r[:n])
		}
		return s
	}
	return Attribution{
		Source: cut(a.Source, 100), Medium: cut(a.Medium, 100), Campaign: cut(a.Campaign, 200), Content: cut(a.Content, 200), Term: cut(a.Term, 200),
		Fbclid: cut(a.Fbclid, 300), Ttclid: cut(a.Ttclid, 300), Gclid: cut(a.Gclid, 300), Sccid: cut(a.Sccid, 300),
		Fbp: cut(a.Fbp, 200), Fbc: cut(a.Fbc, 400), Ttp: cut(a.Ttp, 200), GaClientID: cut(a.GaClientID, 100),
		LandingPage: cut(a.LandingPage, 500), Referrer: cut(a.Referrer, 500),
	}
}

// Empty reports a visit with no source at all.
func (a Attribution) Empty() bool { return a == Attribution{} }

// FromAd reports a visit that came from an ad or a tagged link (it wins over an earlier one).
func (a Attribution) FromAd() bool {
	return a.Source != "" || a.Campaign != "" || a.Fbclid != "" || a.Ttclid != "" || a.Gclid != "" || a.Sccid != ""
}

// Platform is the ad platform the visit points to: a click id decides first, then utm_source.
// "" when the visit came from no known platform.
func (a Attribution) Platform() string {
	switch {
	case a.Fbclid != "":
		return "meta"
	case a.Ttclid != "":
		return "tiktok"
	case a.Gclid != "":
		return "google"
	case a.Sccid != "":
		return "snapchat"
	}
	src := strings.ToLower(a.Source)
	for _, p := range []struct{ platform, word string }{
		{"meta", "facebook"}, {"meta", "instagram"}, {"meta", "meta"}, {"meta", "fb"}, {"meta", "ig"},
		{"tiktok", "tiktok"}, {"google", "google"}, {"google", "youtube"}, {"snapchat", "snap"}, {"whatsapp", "whatsapp"},
	} {
		if strings.Contains(src, p.word) {
			return p.platform
		}
	}
	return ""
}

// sourceLabels are the order source names the dashboard shows.
var sourceLabels = map[string]string{
	"meta": "ميتا", "tiktok": "تيك توك", "google": "جوجل", "snapchat": "سناب شات", "whatsapp": "واتساب",
}

// OrderSource is the order's source, label and the saved details for this visit.
func (a Attribution) OrderSource() (source, label string, detail *orders.OrderAttribution) {
	if !a.FromAd() && a.Referrer == "" {
		return "", "", nil
	}
	source = a.Platform()
	label = sourceLabels[source]
	if source == "" && a.Source != "" {
		source, label = "other", a.Source
	}
	click := a.Fbclid
	for _, c := range []string{a.Ttclid, a.Gclid, a.Sccid} {
		if click == "" {
			click = c
		}
	}
	detail = &orders.OrderAttribution{Source: a.Source, Medium: a.Medium, Campaign: a.Campaign, Content: a.Content, Term: a.Term,
		ClickID: click, LandingPage: a.LandingPage}
	if detail.Source == "" {
		detail.Source = label
	}
	return source, label, detail
}
