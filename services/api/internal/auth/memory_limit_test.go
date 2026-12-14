package auth

import (
	"testing"
	"time"
)

// While Redis is down the limit still holds, and it opens again after the window.
func TestMemoryLimit(t *testing.T) {
	m := &memoryLimit{hits: map[string]memoryHits{}}
	now := time.Unix(1000, 0)
	for i := 1; i <= 20; i++ {
		if !m.allow("login:1.2.3.4", 20, time.Minute, now) {
			t.Fatalf("attempt %d refused", i)
		}
	}
	if m.allow("login:1.2.3.4", 20, time.Minute, now) {
		t.Fatal("attempt 21 allowed")
	}
	if !m.allow("login:5.6.7.8", 20, time.Minute, now) {
		t.Fatal("another address refused")
	}
	if !m.allow("login:1.2.3.4", 20, time.Minute, now.Add(time.Minute+time.Second)) {
		t.Fatal("refused after the window")
	}
}

// A flood of new keys while Redis is down cannot grow the fallback map without bound.
func TestMemoryLimitBounded(t *testing.T) {
	m := &memoryLimit{hits: map[string]memoryHits{}}
	now := time.Unix(1000, 0)
	for i := range 10000 {
		m.hits[string(rune(i))] = memoryHits{count: 1, until: now.Add(time.Hour)}
	}
	if m.allow("new-key", 5, time.Minute, now) {
		t.Fatal("new key allowed into a full map")
	}
	if len(m.hits) != 10000 {
		t.Fatalf("map grew to %d", len(m.hits))
	}
}
