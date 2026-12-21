package main

import (
	"sync/atomic"
	"testing"
	"time"
)

func TestGateWaitsForRunningJobs(t *testing.T) {
	var g gate
	var done, late atomic.Bool
	started := make(chan struct{})
	go func() {
		_ = g.run(func() error { close(started); time.Sleep(100 * time.Millisecond); done.Store(true); return nil })
	}()
	<-started
	if !g.close(5*time.Second) || !done.Load() {
		t.Fatal("the gate closed before the running job finished")
	}
	go func() { _ = g.run(func() error { late.Store(true); return nil }) }()
	time.Sleep(50 * time.Millisecond)
	if late.Load() {
		t.Fatal("a job started after the gate closed")
	}

	var stuck gate
	hold := make(chan struct{})
	defer close(hold)
	up := make(chan struct{})
	go func() { _ = stuck.run(func() error { close(up); <-hold; return nil }) }()
	<-up
	if stuck.close(20 * time.Millisecond) {
		t.Fatal("a job that never ends was reported as finished")
	}
}
