package main

import (
	"sync"
	"time"
)

// gate lets the running jobs finish when the worker stops: cut in the middle, a message already
// handed to Meta was not recorded (sent twice, or left for its 20-minute lease).
type gate struct{ mu sync.RWMutex }

func (g *gate) run(fn func() error) error {
	g.mu.RLock()
	defer g.mu.RUnlock()
	return fn()
}

// close lets no new job start and waits for the running ones, at most wait; false when some still run.
func (g *gate) close(wait time.Duration) bool {
	idle := make(chan struct{})
	go func() { g.mu.Lock(); close(idle) }()
	select {
	case <-idle:
		return true
	case <-time.After(wait):
		return false
	}
}
