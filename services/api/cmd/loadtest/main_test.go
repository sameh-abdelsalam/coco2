package main

import (
	"testing"
	"time"
)

func TestLoopbackTarget(t *testing.T) {
	for target, want := range map[string]bool{
		"http://127.0.0.1:8095/api/v1":          true,
		"postgres://postgres@localhost:5440/db": true,
		"http://[::1]:8095":                     true,
		"https://cocoorders.com/api/v1":         false,
		"http://192.168.1.10:8095":              false,
		"http://0.0.0.0:8095":                   false,
		"://bad url":                            false,
		"":                                      false,
	} {
		if got := loopbackTarget(target); got != want {
			t.Fatalf("loopbackTarget(%q) = %v, want %v", target, got, want)
		}
	}
}

func TestParseStages(t *testing.T) {
	got, err := parseStages("200:2m, 500:30s")
	if err != nil || len(got) != 2 || got[0] != (stage{200, 2 * time.Minute}) || got[1] != (stage{500, 30 * time.Second}) {
		t.Fatalf("got %v, %v", got, err)
	}
	for _, bad := range []string{"", "200", "x:2m", "0:2m", "200:0s", "200:soon"} {
		if _, err := parseStages(bad); err == nil {
			t.Errorf("%q was taken", bad)
		}
	}
}

func TestJudge(t *testing.T) {
	t0 := time.Unix(1000, 0)
	down := []fault{{name: "database", from: t0, to: t0.Add(10 * time.Second)}}
	for _, c := range []struct {
		at   time.Duration
		code int
		want bool
	}{{5 * time.Second, 502, true}, {25 * time.Second, 0, true}, {60 * time.Second, 503, false}, {-30 * time.Second, 500, false}, {60 * time.Second, 409, true}} {
		l := &life{}
		l.log.add(step{at: t0.Add(c.at), took: time.Second, name: "x", code: c.code})
		if got := l.judge(down); got != c.want {
			t.Errorf("code %d at %s: %v, want %v", c.code, c.at, got, c.want)
		}
	}
}
