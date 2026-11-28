package settings

import "encoding/json"

// The ad platforms' server keys in Settings > tracking never go back to the browser (plan
// PLAN_carts_ads_2026-11-28): reading replaces each saved key with "" and sets "<key>Saved": true;
// saving an empty key with "<key>Saved": true keeps the stored one, and "<key>Saved": false (or no
// flag) with an empty key removes it.
var trackingSecrets = [][2]string{
	{"meta", "token"}, {"tiktok", "token"}, {"google", "token"}, {"snapchat", "token"},
	{"googleOffline", "developerToken"}, {"googleOffline", "oauthClientSecret"}, {"googleOffline", "refreshToken"},
}

// maskTracking hides the keys of a tracking section read from the database.
func maskTracking(raw json.RawMessage) json.RawMessage {
	var t map[string]any
	if len(raw) == 0 || json.Unmarshal(raw, &t) != nil {
		return raw
	}
	for _, s := range trackingSecrets {
		obj, ok := t[s[0]].(map[string]any)
		if !ok {
			continue
		}
		v, _ := obj[s[1]].(string)
		obj[s[1]+"Saved"] = v != ""
		obj[s[1]] = ""
	}
	out, err := json.Marshal(t)
	if err != nil {
		return raw
	}
	return out
}

// mergeTracking puts back the stored keys the dashboard did not change, and drops the flags.
func mergeTracking(incoming, stored json.RawMessage) json.RawMessage {
	var in, old map[string]any
	if len(incoming) == 0 || json.Unmarshal(incoming, &in) != nil {
		return incoming
	}
	_ = json.Unmarshal(stored, &old)
	for _, s := range trackingSecrets {
		obj, ok := in[s[0]].(map[string]any)
		if !ok {
			continue
		}
		v, _ := obj[s[1]].(string)
		keep, _ := obj[s[1]+"Saved"].(bool)
		delete(obj, s[1]+"Saved")
		if v == "" && keep {
			if o, ok := old[s[0]].(map[string]any); ok {
				if ov, ok := o[s[1]].(string); ok {
					obj[s[1]] = ov
				}
			}
		}
	}
	out, err := json.Marshal(in)
	if err != nil {
		return incoming
	}
	return out
}
