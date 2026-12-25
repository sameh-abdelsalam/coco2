package logger

import (
	"log/slog"
	"testing"
)

// slog.Error in a package goes to the same JSON log, so the server monitor counts it.
func TestNewIsTheDefault(t *testing.T) {
	old := slog.Default()
	t.Cleanup(func() { slog.SetDefault(old) })
	if log := New("production"); slog.Default() != log {
		t.Fatal("the default logger is another one")
	}
}
