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
	p.remember("A", []string{"x", "y"}, types.EmptyJID)
	if got := p.optionsOf("A"); len(got) != 2 || got[0] != "x" {
		t.Errorf("remembered: %v", got)
	}
	if got := p.optionsOf("unknown"); len(got) != 3 {
		t.Errorf("fallback: %v", got)
	}
}

func TestOnlyTheFirstVoteCounts(t *testing.T) {
	var p pollMemory
	p.remember("A", defaultPollOptions, types.NewJID("201000000000", types.DefaultUserServer))
	if chat, first := p.answer("A"); !first || chat.IsEmpty() {
		t.Fatalf("first vote: first=%v chat=%v", first, chat)
	}
	if _, first := p.answer("A"); first {
		t.Error("second vote counted")
	}
	if _, first := p.answer("unknown"); !first {
		t.Error("vote on a poll sent before a restart was dropped")
	}
}

func TestNumbersFallback(t *testing.T) {
	if got := numbersFallback(defaultPollOptions); got != "*للرد اكتب رقمًا واحدًا:*\n*1*  تأكيد الطلب\n*2*  تعديل الطلب\n*3*  إلغاء الطلب" {
		t.Errorf("fallback: %q", got)
	}
}
