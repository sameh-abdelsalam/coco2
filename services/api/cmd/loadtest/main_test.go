package main

import "testing"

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
