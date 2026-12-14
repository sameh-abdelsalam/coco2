package main

import (
	"testing"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/types"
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
	p.remember("T1", "A", []string{"x", "y"}, types.EmptyJID)
	if got := p.optionsOf("T1", "A"); len(got) != 2 || got[0] != "x" {
		t.Errorf("remembered: %v", got)
	}
	if got := p.optionsOf("T1", "unknown"); len(got) != 3 {
		t.Errorf("fallback: %v", got)
	}
}

func TestOnlyTheFirstVoteCounts(t *testing.T) {
	var p pollMemory
	p.remember("T1", "A", defaultPollOptions, types.NewJID("201000000000", types.DefaultUserServer))
	if chat, first := p.answer("T1", "A"); !first || chat.IsEmpty() {
		t.Fatalf("first vote: first=%v chat=%v", first, chat)
	}
	if _, first := p.answer("T1", "A"); first {
		t.Error("second vote counted")
	}
	if _, first := p.answer("T1", "unknown"); !first {
		t.Error("vote on a poll sent before a restart was dropped")
	}
}

func TestNumbersFallback(t *testing.T) {
	if got := numbersFallback(defaultPollOptions); got != "*للرد اكتب رقمًا واحدًا:*\n*1*  تأكيد الطلب\n*2*  تعديل الطلب\n*3*  إلغاء الطلب" {
		t.Errorf("fallback: %q", got)
	}
}

// The same message id in two stores is two polls: one store's vote never answers the other's.
func TestPollMemoryIsPerStore(t *testing.T) {
	var p pollMemory
	p.remember("T1", "A", []string{"x", "y"}, types.EmptyJID)
	p.remember("T2", "A", []string{"p", "q", "r"}, types.EmptyJID)
	if got := p.optionsOf("T1", "A"); len(got) != 2 || got[0] != "x" {
		t.Fatalf("T1 options = %v", got)
	}
	if _, first := p.answer("T1", "A"); !first {
		t.Fatal("T1 first vote")
	}
	if _, first := p.answer("T2", "A"); !first {
		t.Fatal("T2 vote was answered by T1")
	}
}
