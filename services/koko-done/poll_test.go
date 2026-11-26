package main

import (
	"testing"

	"go.mau.fi/whatsmeow"
)

func TestChoiceOf(t *testing.T) {
	hashes := whatsmeow.HashPollOptions(defaultPollOptions)
	for i, h := range hashes {
		if got := choiceOf(defaultPollOptions, [][]byte{h}); got != i+1 {
			t.Errorf("option %d: got %d", i+1, got)
		}
	}
	if got := choiceOf(defaultPollOptions, nil); got != 0 {
		t.Errorf("taken back vote: got %d", got)
	}
	if got := choiceOf(defaultPollOptions, [][]byte{[]byte("other")}); got != 0 {
		t.Errorf("unknown option: got %d", got)
	}
}

func TestPollMemoryFallsBackToDefaults(t *testing.T) {
	var p pollMemory
	p.remember("A", []string{"x", "y"})
	if got := p.optionsOf("A"); len(got) != 2 || got[0] != "x" {
		t.Errorf("remembered: %v", got)
	}
	if got := p.optionsOf("unknown"); len(got) != 3 {
		t.Errorf("fallback: %v", got)
	}
}
