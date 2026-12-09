package carriers

import (
	"errors"
	"sort"
	"strings"
	"sync"
	"time"
)

// Registry holds the companies CoCo Orders can connect. A company appears in the dashboard only once its
// adapter is registered here (CLAUDE.md: no company card before its API really works).
type Registry struct {
	mu   sync.RWMutex
	byID map[string]Carrier
}

func NewRegistry(cs ...Carrier) *Registry {
	r := &Registry{byID: map[string]Carrier{}}
	for _, c := range cs {
		r.byID[c.ID()] = c
	}
	return r
}

func (r *Registry) Get(id string) (Carrier, bool) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	c, ok := r.byID[id]
	return c, ok
}

// All returns the registered companies sorted by id.
func (r *Registry) All() []Carrier {
	r.mu.RLock()
	defer r.mu.RUnlock()
	out := make([]Carrier, 0, len(r.byID))
	for _, c := range r.byID {
		out = append(out, c)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID() < out[j].ID() })
	return out
}

// StatusMap maps a company's own status codes or names to the canonical statuses; anything not
// listed is Unknown, never guessed.
type StatusMap map[string]Status

func (m StatusMap) Of(raw string) Status {
	if s, ok := m[strings.ToUpper(strings.TrimSpace(raw))]; ok {
		return s
	}
	return Unknown
}

// NextPoll is how long to wait before asking a company again about a shipment: terminal shipments
// are not polled, failed attempts and returns more often than the rest (15 to 30 minutes).
func NextPoll(s Status) (time.Duration, bool) {
	switch {
	case s.Terminal():
		return 0, false
	case s == FailedAttempt || s == RTO || s == OnHold:
		return 15 * time.Minute, true
	default:
		return 30 * time.Minute, true
	}
}

// Retryable reports whether a failed call may be tried again later: a company's own refusal of
// the request (ErrRejected) and an unsupported action never are.
func Retryable(err error) bool {
	return err != nil && !isAny(err, ErrRejected, ErrUnsupported, ErrReconnect)
}

func isAny(err error, targets ...error) bool {
	for _, t := range targets {
		if errors.Is(err, t) {
			return true
		}
	}
	return false
}
