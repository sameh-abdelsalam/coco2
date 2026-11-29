package integrations

import (
	"testing"

	"koko/services/api/internal/platform/money"
)

func company(id, number, name string, govs map[string]int64) Integration {
	rates := map[string]GovernorateRate{}
	for g, price := range govs {
		rates[g] = GovernorateRate{Ships: true, ShippingPrices: ShippingPrices{Price: ptr(money.Piasters(price))}}
	}
	return Integration{ID: id, Number: number, Kind: "shipping", Name: name, Installed: true, Enabled: true, Settings: IntegrationSettings{Rates: rates}}
}

func TestOneMethodPerGovernorate(t *testing.T) {
	a := company("co_a", "SH-102", "سريع", map[string]int64{"القاهرة": 6000, "الجيزة": 6000})
	b := company("co_b", "SH-101", "الأمان", map[string]int64{"الجيزة": 5000, "أسوان": 9000})
	apps := []Integration{a, b}

	// An overlap from before the rule: the older number serves it.
	if got := ServingMethod(apps, "الجيزة"); got == nil || got.ID != "co_b" {
		t.Fatalf("الجيزة served by %+v, want co_b", got)
	}
	if got := ServingMethod(apps, "القاهرة"); got == nil || got.ID != "co_a" {
		t.Fatalf("القاهرة served by %+v, want co_a", got)
	}
	if ServingMethod(apps, "المنيا") != nil {
		t.Fatal("المنيا has no method")
	}

	taken := Conflicts(apps, a)
	if len(taken) != 1 || taken["الجيزة"] != "الأمان" {
		t.Fatalf("conflicts = %v", taken)
	}

	// A governorate switched off, without a price, or on a stopped method serves nobody.
	off := b
	off.Enabled = false
	if len(Conflicts([]Integration{a, off}, a)) != 0 {
		t.Fatal("a stopped method must not block")
	}
	noPrice := company("co_c", "SH-103", "بدون سعر", nil)
	noPrice.Settings.Rates = map[string]GovernorateRate{"القاهرة": {Ships: true}}
	if len(Conflicts([]Integration{a, noPrice}, noPrice)) != 0 {
		t.Fatal("a governorate without a price must not count")
	}
}

// Two methods sharing a governorate from before the rule: the one serving it today (older number)
// can still be saved, only the newer one is asked to stop it (third live review, H-12).
func TestOldOverlapDoesNotBlockTheServingMethod(t *testing.T) {
	a := company("co_a", "SH-102", "سريع", map[string]int64{"الجيزة": 6000})
	b := company("co_b", "SH-101", "الأمان", map[string]int64{"الجيزة": 5000})
	apps := []Integration{a, b}
	if taken := Conflicts(apps, b); len(taken) != 0 {
		t.Fatalf("the serving method must save, got %v", taken)
	}
	if taken := Conflicts(apps, a); taken["الجيزة"] != "الأمان" {
		t.Fatalf("the newer method must be asked to stop it, got %v", taken)
	}
	// The older method still cannot take a governorate the newer one serves alone.
	grab := b
	grab.Settings.Rates = map[string]GovernorateRate{"الجيزة": b.Settings.Rates["الجيزة"], "القاهرة": a.Settings.Rates["الجيزة"]}
	apps2 := []Integration{company("co_a", "SH-102", "سريع", map[string]int64{"القاهرة": 6000}), b}
	if taken := Conflicts(apps2, grab); taken["القاهرة"] != "سريع" {
		t.Fatalf("a new governorate served elsewhere must be refused, got %v", taken)
	}
}
