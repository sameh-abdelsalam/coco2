// CoCo Done (coco-done): the WhatsApp service. One process that keeps every merchant's WhatsApp session (whatsmeow, no browser),
// sends order messages with anti-ban pacing, and publishes customer replies to Redis for the API.
// Internal only: it listens on localhost and every request needs WA_TOKEN.
package main

import (
	"context"
	"database/sql"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	_ "github.com/lib/pq"
	"github.com/redis/go-redis/v9"
	"go.mau.fi/whatsmeow/store"
	"go.mau.fi/whatsmeow/store/sqlstore"
	waLog "go.mau.fi/whatsmeow/util/log"
	"google.golang.org/protobuf/proto"
)

func main() {
	// Parked (owner, 2026-12-08): official Meta ways only. Starting this service by accident
	// (a stray enable or restart) must not reconnect every merchant's WhatsApp session, so it
	// refuses to run until COCO_DONE=on is set again, the same switch the API reads.
	if os.Getenv("COCO_DONE") != "on" {
		log.Fatal("coco-done is parked: set COCO_DONE=on to turn it back on")
	}
	cfg := loadConfig()
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	db, err := sql.Open("postgres", cfg.DatabaseURL)
	must(err, "open database")
	db.SetMaxOpenConns(20)
	db.SetMaxIdleConns(10)
	db.SetConnMaxIdleTime(5 * time.Minute)

	store.DeviceProps.Os = proto.String("CoCo Done")
	container := sqlstore.NewWithDB(db, "postgres", waLog.Stdout("store", "WARN", false))
	must(container.Upgrade(ctx), "upgrade whatsmeow tables")

	sessions := newSessionTable(db)
	must(sessions.migrate(ctx), "create wa_sessions table")

	ropts, err := redis.ParseURL(cfg.RedisURL)
	must(err, "parse REDIS_URL")
	rdb := redis.NewClient(ropts)
	must(rdb.Ping(ctx).Err(), "connect redis")

	mgr := newManager(cfg, container, sessions, newPublisher(rdb, cfg.EventsStream))
	must(mgr.restoreAll(ctx), "restore sessions")

	srv := &http.Server{Addr: cfg.Addr, Handler: newAPI(cfg, mgr), ReadHeaderTimeout: 10 * time.Second, ReadTimeout: 30 * time.Second, IdleTimeout: 120 * time.Second, MaxHeaderBytes: 1 << 20}
	go func() {
		log.Printf("coco-done listening on %s", cfg.Addr)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("http: %v", err)
		}
	}()

	<-ctx.Done()
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdownCtx)
	mgr.closeAll()
	log.Print("coco-done stopped")
}

func must(err error, what string) {
	if err != nil {
		log.Fatalf("%s: %v", what, err)
	}
}

func env(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}
