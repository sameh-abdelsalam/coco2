package main

import (
	"context"
	"net"
	"net/http"
	"time"
)

// stopWait is how long a stopping API lets its running requests finish; longer than db.BusyGuard's
// wait, shorter than systemd's 90 s.
const stopWait = 25 * time.Second

// serve answers on ln until ctx ends, then stops taking requests and lets the running ones finish.
// Their contexts stay alive: cancelling them (until 2026-12-21) cut every save in flight at each
// deploy. The live streams, which never finish, are ended by events.Hub when the same ctx ends.
func serve(ctx context.Context, srv *http.Server, ln net.Listener, wait time.Duration) error {
	failed := make(chan error, 1)
	go func() { failed <- srv.Serve(ln) }()
	select {
	case err := <-failed:
		return err
	case <-ctx.Done():
	}
	shutCtx, cancel := context.WithTimeout(context.Background(), wait)
	defer cancel()
	return srv.Shutdown(shutCtx)
}
