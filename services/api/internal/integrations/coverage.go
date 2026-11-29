package integrations

import (
	"sort"
	"strconv"
	"strings"
)

// One shipping method per governorate (owner, 2026-11-28): a governorate is served by the
// enabled shipping method that ships there with a price. The dashboard checks the same rule in
// `lib/shipping-coverage.ts`.

// Serves reports whether an installed, enabled shipping method ships to a governorate with a price.
func Serves(app Integration, governorate string) bool {
	if app.Kind != "shipping" || !app.Installed || !app.Enabled {
		return false
	}
	g, ok := app.Settings.Rates[governorate]
	return ok && g.Ships && g.Price != nil
}

// numberOrder sorts methods by their SH number (older first), then by id, so a store that had
// overlaps before the rule always gets the same method.
func numberOrder(apps []Integration) []*Integration {
	out := make([]*Integration, 0, len(apps))
	for i := range apps {
		if apps[i].Kind == "shipping" {
			out = append(out, &apps[i])
		}
	}
	n := func(a *Integration) int {
		v, _ := strconv.Atoi(strings.TrimPrefix(a.Number, "SH-"))
		if v == 0 {
			return 1 << 30
		}
		return v
	}
	sort.SliceStable(out, func(i, j int) bool {
		if n(out[i]) != n(out[j]) {
			return n(out[i]) < n(out[j])
		}
		return out[i].ID < out[j].ID
	})
	return out
}

// ServingMethod is the shipping method that serves a governorate (nil: none).
func ServingMethod(apps []Integration, governorate string) *Integration {
	for _, a := range numberOrder(apps) {
		if Serves(*a, governorate) {
			return a
		}
	}
	return nil
}

// Conflicts lists, for each governorate the candidate serves, the name of another method that
// already serves it. An empty map means the candidate can be saved.
//
// A governorate two methods already shared before the rule stays with the method that serves it
// today (the older SH number): saving that method is allowed, and only the newer one is asked to
// stop it. Before, each blocked the other and neither could be saved (third live review, H-12).
// A governorate the candidate does not serve yet is refused when any other method serves it.
func Conflicts(apps []Integration, candidate Integration) map[string]string {
	out := map[string]string{}
	var saved *Integration
	for i := range apps {
		if apps[i].ID == candidate.ID {
			saved = &apps[i]
		}
	}
	for gov := range candidate.Settings.Rates {
		if !Serves(candidate, gov) {
			continue
		}
		before := true
		for _, a := range numberOrder(apps) {
			if a.ID == candidate.ID {
				before = false
				continue
			}
			keeps := !before && saved != nil && Serves(*saved, gov)
			if !keeps && Serves(*a, gov) {
				out[gov] = a.Name
				break
			}
		}
	}
	return out
}
