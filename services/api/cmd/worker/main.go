package main

import (
	"context"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/redis/go-redis/v9"

	"koko/services/api/internal/config"
	"koko/services/api/internal/db"
	"koko/services/api/internal/orders"
	"koko/services/api/internal/platform/logger"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		panic(err)
	}
	log := logger.New(cfg.AppEnv)
	log.Info("starting koko-worker", "config", cfg.String())

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	pool, err := db.OpenPool(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Error("database connection failed", "error", err)
		os.Exit(1)
	}
	defer pool.Close()

	rdbOpts, err := redis.ParseURL(cfg.RedisURL)
	if err != nil {
		log.Error("redis url invalid", "error", err)
		os.Exit(1)
	}
	rdb := redis.NewClient(rdbOpts)
	defer func() { _ = rdb.Close() }()
	if err := rdb.Ping(ctx).Err(); err != nil {
		log.Error("redis ping failed", "error", err)
		os.Exit(1)
	}

	// Timed order jobs: transfer matching and waiting times (O3); WhatsApp jobs join in O4.
	ordersStore := orders.NewStore(pool)
	ticker := time.NewTicker(orders.SweepEvery)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			log.Info("shutting down koko-worker")
			return
		case <-ticker.C:
			if err := ordersStore.Sweep(ctx); err != nil && ctx.Err() == nil {
				log.Error("order sweep failed", "error", err)
			}
		}
	}
}
