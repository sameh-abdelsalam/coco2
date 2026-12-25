package logger

import (
	"log/slog"
	"os"
)

// New creates a structured JSON logger for the given environment. It is the default too, so
// slog.Error in a package writes the same line the server monitor counts (coco-monitor.sh).
func New(appEnv string) *slog.Logger {
	level := slog.LevelInfo
	if appEnv == "development" {
		level = slog.LevelDebug
	}
	handler := slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{
		Level: level,
	})
	log := slog.New(handler)
	slog.SetDefault(log)
	return log
}
