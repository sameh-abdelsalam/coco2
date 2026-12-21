package main

import (
	"context"
	"io"
	"net"
	"net/http"
	"testing"
	"time"
)

// A request running when the API is told to stop finishes with its own answer.
func TestStopLetsRunningRequestsFinish(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	ctx, stop := context.WithCancel(context.Background())
	defer stop()
	started := make(chan struct{})
	srv := &http.Server{ReadHeaderTimeout: time.Second, Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		close(started)
		select {
		case <-r.Context().Done():
			w.WriteHeader(http.StatusInternalServerError)
		case <-time.After(300 * time.Millisecond):
			_, _ = io.WriteString(w, "saved")
		}
	})}
	ended := make(chan error, 1)
	go func() { ended <- serve(ctx, srv, ln, 5*time.Second) }()
	go func() { <-started; stop() }()
	res, err := http.Get("http://" + ln.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = res.Body.Close() }()
	body, _ := io.ReadAll(res.Body)
	if res.StatusCode != http.StatusOK || string(body) != "saved" {
		t.Fatalf("the running request got %d %q", res.StatusCode, body)
	}
	if err := <-ended; err != nil {
		t.Fatal(err)
	}
}
