package db

import (
	"context"
	"errors"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
)

func TestEachStore(t *testing.T) {
	stores := make([]uuid.UUID, 40)
	for i := range stores {
		stores[i] = uuid.New()
	}
	slow := make(chan struct{})
	var done atomic.Int32
	out := make(chan []error)
	go func() {
		out <- EachStore(context.Background(), "test", stores, func(_ context.Context, tid uuid.UUID) error {
			switch tid {
			case stores[0]:
				<-slow
			case stores[1]:
				panic("bad row")
			case stores[2]:
				return errors.New("refused")
			}
			done.Add(1)
			return nil
		})
	}()
	// The first store hangs: the 37 healthy ones finish all the same.
	for end := time.Now().Add(5 * time.Second); done.Load() < 37; time.Sleep(time.Millisecond) {
		if time.Now().After(end) {
			t.Fatalf("one slow store held the others: %d done", done.Load())
		}
	}
	close(slow)
	if errs := <-out; len(errs) != 2 {
		t.Fatalf("want the crash and the refusal, got %v", errs)
	}
}
