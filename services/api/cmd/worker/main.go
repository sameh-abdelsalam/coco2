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
	"koko/services/api/internal/whatsapp"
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

	// Timed order jobs (transfers, reminders, confirmation timers) and WhatsApp delivery every tick;
	// Koko Done's events (link state, customer replies, results) are read continuously.
	ordersStore := orders.NewStore(pool)
	wa := whatsapp.NewWorker(pool, rdb, whatsapp.NewClient(cfg.WAAddr, cfg.WAToken), ordersStore, log)
	host, _ := os.Hostname()
	go wa.ReadEvents(ctx, "worker-"+host)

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
			if err := wa.Deliver(ctx); err != nil && ctx.Err() == nil {
				log.Error("whatsapp delivery failed", "error", err)
			}
		}
	}
}
