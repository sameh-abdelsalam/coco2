package settings

import "encoding/json"

// setup is the guided setup of a new store: the steps the owner went through (or left as they are),
// and whether it stops opening by itself. What a step still needs is read from the store itself.
type setup struct {
	Reviewed []string `json:"reviewed"`
	Hidden   bool     `json:"hidden"`
}

// cleanSetup keeps the known fields only; false for a list longer than any setup could have.
func cleanSetup(raw json.RawMessage) (json.RawMessage, bool) {
	var s setup
	if json.Unmarshal(raw, &s) != nil || len(s.Reviewed) > 30 {
		return nil, false
	}
	for _, step := range s.Reviewed {
		if step == "" || len(step) > 40 {
			return nil, false
		}
	}
	if s.Reviewed == nil {
		s.Reviewed = []string{}
	}
	out, err := json.Marshal(s)
	return out, err == nil
}
