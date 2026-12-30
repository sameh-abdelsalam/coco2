package main

import (
	"context"
	"net"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"

	"coco/services/api/internal/ads"
	"coco/services/api/internal/billing"
	"coco/services/api/internal/carriers"
	carriersall "coco/services/api/internal/carriers/all"
	"coco/services/api/internal/catalog"
	"coco/services/api/internal/config"
	"coco/services/api/internal/customers"
	"coco/services/api/internal/db"
	"coco/services/api/internal/discounts"
	"coco/services/api/internal/domains"
	"coco/services/api/internal/events"
	"coco/services/api/internal/integrations"
	"coco/services/api/internal/mail"
	"coco/services/api/internal/metachannels"
	"coco/services/api/internal/notify"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/paydevices"
	"coco/services/api/internal/platform/idempotency"
	"coco/services/api/internal/platform/logger"
	"coco/services/api/internal/platform/objectstore"
	"coco/services/api/internal/platformwa"
	"coco/services/api/internal/settings"
	"coco/services/api/internal/storefront"
	"coco/services/api/internal/uploads"
	"coco/services/api/internal/webhooks"
	"coco/services/api/internal/whatsapp"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		panic(err)
	}
	log := logger.New(cfg.AppEnv)
	log.Info("starting coco-worker", "config", cfg.String())

	// sig ends when the worker is told to stop: no new job starts. ctx, which the jobs run on, ends
	// only after the running ones finished (gate).
	sig, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	ctx, stopJobs := context.WithCancel(context.Background())
	defer stopJobs()
	var jobs gate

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
	// Redis down must not stall requests or stop a restart (C7): short waits, one retry, start anyway.
	rdbOpts.DialTimeout, rdbOpts.ReadTimeout, rdbOpts.WriteTimeout, rdbOpts.MaxRetries = time.Second, 500*time.Millisecond, 500*time.Millisecond, 1
	rdb := redis.NewClient(rdbOpts)
	defer func() { _ = rdb.Close() }()
	if err := rdb.Ping(ctx).Err(); err != nil {
		log.Error("redis ping failed, starting without it", "error", err)
	}
	// job runs one named job; with two worker copies only one runs it at a time (C8, db.Exclusive).
	job := func(name string, fn func() error) error {
		return jobs.run(func() error { return db.Exclusive(ctx, pool, name, fn) })
	}
	// Changes the worker makes reach the dashboards live.
	events.Use(rdb)
	// Messages go out and come in as soon as they are written; the tickers below are the safety net
	// (a wake lost while Redis was down, retries that became due).
	wakes := events.Wakes(sig, events.WakeMetaInbound, events.WakeMetaSend, events.WakeChatMedia, events.WakeWADeliver, events.WakeWebhooks, events.WakeAds)

	// Timed order jobs (transfers, reminders, confirmation timers) and WhatsApp delivery every tick;
	// CoCo Done's events (link state, customer replies, results) are read continuously.
	ordersStore := orders.NewStore(pool)
	orders.SetLinkBase("https://" + cfg.BaseDomain)
	wa := whatsapp.NewWorker(pool, rdb, whatsapp.NewClient(cfg.WAAddr, cfg.WAToken), ordersStore, log)
	if cfg.CoCoDone {
		host, _ := os.Hostname()
		go wa.ReadEvents(sig, "worker-"+host)
	} else {
		wa.Park() // official Meta numbers only (owner, 2026-12-08)
	}
	// The jobs that send something out run each on its own loop: a slow receiver never holds up order
	// timers, transfers, carts or carriers (audit A48).
	loop := func(name string, wake <-chan struct{}, pass func(context.Context) error) {
		t := time.NewTicker(orders.SweepEvery)
		defer t.Stop()
		for {
			select {
			case <-sig.Done():
				return
			case <-wake:
				// shortcut: a pass also looks at every listed store whose work waits (a template in
				// review, a dead address); half a second gathers a burst, name the store in the wake if thousands wait.
				time.Sleep(500 * time.Millisecond)
			case <-t.C:
			}
			if err := job(name, func() error { return pass(ctx) }); err != nil && ctx.Err() == nil {
				log.Error("job failed", "job", name, "error", err)
			}
		}
	}

	// Abandoned carts and their recovery messages (storefront plan S4), once a minute: the delays
	// are in minutes.
	shop := storefront.NewService(pool, catalog.NewPGStore(pool), settings.NewStore(pool), integrations.NewPGStore(pool), discounts.NewPGStore(pool), ordersStore)
	adsWorker := ads.NewWorker(pool, ads.NewSender())
	hookSealer, err := webhooks.NewSealer(cfg.AppSecret)
	if err != nil {
		log.Error("webhook secrets setup failed", "err", err)
		os.Exit(1)
	}
	hooksWorker := webhooks.NewWorker(pool, hookSealer)
	// Shipping companies: ask about open shipments (fallback for pushes, and companies without them).
	carrierSealer, err := carriers.NewSealer(cfg.AppSecret)
	if err != nil {
		log.Error("carriers setup failed", "error", err)
		os.Exit(1)
	}
	metaSender, err := metachannels.NewSender(pool, cfg.AppSecret, cfg.MetaSystemToken)
	if err != nil {
		log.Error("meta sender", "err", err)
		os.Exit(1)
	}
	// Confirmations through the official connect (plan W1/W2): sent by the WhatsApp worker through
	// the store's official number, and the customer's button (or typing 1 or 3) moves the order.
	wa.WithOfficial(metaSender)
	metaSender.OnWhatsAppReply = func(ctx context.Context, tid uuid.UUID, phone, payload, text string) error {
		reply := orders.Reply(payload)
		ok := reply == orders.ReplyConfirm || reply == orders.ReplyCancel
		if !ok {
			reply, ok = orders.ParseReply(text)
		}
		if !ok && payload == "" {
			// A text, not an answer: the order waiting for one shows «يحتاج إجراء» with the words.
			return ordersStore.CustomerWrote(ctx, tid, phone, text)
		}
		if !ok {
			return nil
		}
		_, err := ordersStore.CustomerReply(ctx, tid, phone, reply, "")
		return err
	}
	metaSender.OnWhatsAppFailed = ordersStore.MarkSendFailed
	go loop("wa-deliver", wakes[events.WakeWADeliver], wa.Deliver)
	go loop("ads", wakes[events.WakeAds], adsWorker.RunOnce)             // order signals and queued ad events, with retries
	go loop("webhooks", wakes[events.WakeWebhooks], hooksWorker.RunOnce) // signed deliveries, with retries
	// Uploaded images no record ever used (picked, then the page left unsaved) are deleted once a
	// day; every image a product, category, setting or theme holds is kept (owner 2026-12-07).
	var purgeImages billing.ObjectDeleter // a deleted store's images go too
	if cfg.Images.Ready() {
		images, err := objectstore.New(cfg.Images.Endpoint, cfg.Images.Bucket, cfg.Images.AccessKey, cfg.Images.SecretKey)
		if err != nil {
			log.Error("image storage setup failed", "err", err)
			os.Exit(1)
		}
		purgeImages = images
		metaSender.WithMedia(images, cfg.Images.PublicURL)
		go func() {
			t := time.NewTicker(24 * time.Hour)
			defer t.Stop()
			for {
				var n int
				if err := job("images-sweep", func() (err error) { n, err = uploads.Sweep(ctx, pool, images, time.Now()); return err }); err != nil && ctx.Err() == nil {
					log.Error("unused images sweep", "err", err)
				} else if n > 0 {
					log.Info("unused images deleted", "count", n)
				}
				select {
				case <-sig.Done():
					return
				case <-t.C:
				}
			}
		}()
	}
	// Filed Meta webhook bodies are removed after 7 days (the messages stay), once a day.
	go func() {
		t := time.NewTicker(24 * time.Hour)
		defer t.Stop()
		for {
			if err := job("meta-cleanup", func() error { _, err := metachannels.Cleanup(ctx, pool); return err }); err != nil && ctx.Err() == nil {
				log.Error("meta inbound cleanup", "err", err)
			}
			select {
			case <-sig.Done():
				return
			case <-t.C:
			}
		}
	}()
	// Customer lists pushed to Meta ad accounts (plan A6): checked every 5 minutes, each list pushed once a day;
	// orders of chats opened by click-to-WhatsApp ads reported to Meta on the same beat (plan P4b).
	go func() {
		t := time.NewTicker(5 * time.Minute)
		defer t.Stop()
		for {
			_ = job("meta-audiences", func() error {
				if _, errs := metaSender.SyncAudiences(ctx); ctx.Err() == nil {
					for _, err := range errs {
						log.Error("meta audiences", "err", err)
					}
				}
				if _, errs := metaSender.SyncWhatsAppOrders(ctx); ctx.Err() == nil {
					for _, err := range errs {
						log.Error("meta whatsapp order events", "err", err)
					}
				}
				return nil
			})
			select {
			case <-sig.Done():
				return
			case <-t.C:
			}
		}
	}()
	// Ad spend from Meta for stores with the official ads connect, every 6 hours (plan A3).
	go func() {
		t := time.NewTicker(6 * time.Hour)
		defer t.Stop()
		for {
			_ = job("meta-spend", func() error {
				if _, errs := metaSender.SyncSpend(ctx, time.Now()); ctx.Err() == nil {
					for _, err := range errs {
						log.Error("meta ad spend", "err", err)
					}
				}
				return nil
			})
			select {
			case <-sig.Done():
				return
			case <-t.C:
			}
		}
	}()
	// Meta webhooks (WhatsApp Cloud API, Messenger, Instagram) into each store's conversations, and
	// the replies out, on their own loop so a burst of messages never holds up order timers (docs/15).
	batches := func(name string, size int, pass func() (int, error)) {
		_ = job(name, func() error {
			for {
				n, err := pass()
				if err != nil && ctx.Err() == nil {
					log.Error(name, "err", err)
				}
				if err != nil || n < size || sig.Err() != nil {
					return nil
				}
			}
		})
	}
	inbound := func(pass func(context.Context, *pgxpool.Pool, *metachannels.Sender) (int, error)) {
		batches("meta-inbound", metachannels.ProcessBatch, func() (int, error) { return pass(ctx, pool, metaSender) })
	}
	replies := func() {
		batches("meta-send", metachannels.SendBatch, func() (int, error) { return metaSender.SendDue(ctx) })
	}
	go func() {
		t := time.NewTicker(orders.SweepEvery)
		defer t.Stop()
		for {
			select {
			case <-sig.Done():
				return
			case <-wakes[events.WakeMetaInbound]:
				// A burst is filed together, and a status never comes before its message's id is saved.
				time.Sleep(500 * time.Millisecond)
				inbound(metachannels.ProcessNew)
			case <-wakes[events.WakeMetaSend]:
				replies()
			case <-t.C:
				inbound(metachannels.Process)
				replies()
			}
		}
	}()
	// Customers' pictures, videos and voices are copied on their own, so a large one holds up no message.
	go func() {
		t := time.NewTicker(orders.SweepEvery)
		defer t.Stop()
		for {
			batches("chat-media", metachannels.FetchBatch, func() (int, error) { return metaSender.FetchDue(ctx) })
			select {
			case <-sig.Done():
				return
			case <-wakes[events.WakeChatMedia]:
			case <-t.C:
			}
		}
	}()
	carriersHandler := carriers.NewHandler(pool, carriersall.Registry(), carriers.NewStore(pool, carrierSealer))
	if cfg.CarrierDelivers {
		carriersHandler.OnDelivered(ordersStore.DeliveredByCarrier)
	}
	carrierPoller := carriers.NewPoller(carriersHandler)
	// Carrier polling runs on its own: a slow shipping company never holds up order timers,
	// transfers or messages (audit A49).
	go func() {
		t := time.NewTicker(orders.SweepEvery)
		defer t.Stop()
		for {
			select {
			case <-sig.Done():
				return
			case <-t.C:
				if err := job("carriers", func() error { return carrierPoller.RunOnce(ctx) }); err != nil && ctx.Err() == nil {
					log.Error("carrier polling", "err", err)
				}
			}
		}
	}()
	// Custom domains: DNS checks, Let's Encrypt certificates and renewals, and the certificate files
	// nginx reads by name, once a minute.
	domainStore, err := domains.NewStore(pool, cfg.AppSecret)
	if err != nil {
		log.Error("domains setup failed", "error", err)
		os.Exit(1)
	}
	issuer := &domains.ACMEIssuer{Directory: cfg.ACMEDirectory, Email: cfg.ACMEEmail, Keys: domainStore, Challenges: domainStore}
	domainsWorker := domains.NewWorker(domainStore, net.DefaultResolver, issuer, cfg.DomainTarget, cfg.CertDir, log)
	lastCartSweep := time.Time{}
	lastKeysCleanup := time.Time{}
	lastTierRefresh := time.Time{}
	// Subscription messages from the platform WhatsApp number (off until PLATFORM_WA_PHONE_ID is set).
	billingStore := billing.NewStore(pool, cfg.SubscriptionPrice)
	platformwa.SetGraphURL(cfg.PlatformWAGraphURL)
	metachannels.SetGraphURL(cfg.PlatformWAGraphURL)
	platformWA := platformwa.New(cfg.PlatformWAPhoneID, cfg.MetaSystemToken)
	notices := billing.Notices{WA: platformWA, Mail: mail.NewSender(cfg.SMTPHost, cfg.SMTPPort, cfg.MailFrom, cfg.MailName), Link: cfg.PublicURL + "/settings/subscription"}
	lastNotices := time.Time{}

	go func() {
		ticker := time.NewTicker(orders.SweepEvery)
		defer ticker.Stop()
		for {
			select {
			case <-sig.Done():
				return
			case <-ticker.C:
				if err := job("orders-sweep", func() error { return ordersStore.Sweep(ctx) }); err != nil && ctx.Err() == nil {
					log.Error("order sweep failed", "error", err)
				}
				// Customer tiers that only time changes (a refusal leaving the last 30 days), once a day.
				if time.Since(lastTierRefresh) >= customers.RefreshTiersEvery {
					var n int
					if err := job("tiers", func() (err error) { n, err = customers.RefreshTiers(ctx, pool); return err }); err != nil && ctx.Err() == nil {
						log.Error("customer tier refresh failed", "error", err)
					} else if lastTierRefresh = time.Now(); n > 0 {
						log.Info("customer tiers refreshed", "changed", n)
					}
				}
				if platformWA != nil && time.Since(lastNotices) >= billing.NoticesEvery {
					if err := job("notices", func() error { return billingStore.SendNotices(ctx, notices, log) }); err != nil && ctx.Err() == nil {
						log.Error("subscription notices failed", "error", err)
					} else {
						lastNotices = time.Now()
					}
				}
				if time.Since(lastKeysCleanup) >= time.Hour {
					done := true
					var n int
					if err := job("store-purge", func() (err error) { n, err = billingStore.PurgeStores(ctx, purgeImages); return err }); err != nil && ctx.Err() == nil {
						log.Error("store purge failed", "error", err)
						done = false
					} else if n > 0 {
						log.Info("stores deleted after the subscription ended", "count", n)
					}
					if err := job("idempotency", func() error { return idempotency.Cleanup(ctx, pool) }); err != nil && ctx.Err() == nil {
						log.Error("idempotency cleanup failed", "error", err)
						done = false
					}
					if err := job("notifications-cleanup", func() error { return notify.Cleanup(ctx, pool) }); err != nil && ctx.Err() == nil {
						log.Error("notifications cleanup failed", "error", err)
						done = false
					}
					if err := job("pay-phones", func() error { return paydevices.TellSilent(ctx, pool) }); err != nil && ctx.Err() == nil {
						log.Error("silent pay phones check failed", "error", err)
						done = false
					}
					if err := job("refused-checkouts-cleanup", func() error { return orders.CleanupRefused(ctx, pool) }); err != nil && ctx.Err() == nil {
						log.Error("refused checkouts cleanup failed", "error", err)
						done = false
					}
					if err := job("webhooks-cleanup", func() error { return webhooks.Cleanup(ctx, pool) }); err != nil && ctx.Err() == nil {
						log.Error("webhook deliveries cleanup failed", "error", err)
						done = false
					}
					if err := job("ads-cleanup", func() error { return ads.Cleanup(ctx, pool) }); err != nil && ctx.Err() == nil {
						log.Error("ad events cleanup failed", "error", err)
						done = false
					}
					if done {
						lastKeysCleanup = time.Now()
					}
				}
				if time.Since(lastCartSweep) >= time.Minute {
					done := true
					if err := job("carts", func() error { return shop.SweepCarts(ctx) }); err != nil && ctx.Err() == nil {
						log.Error("cart recovery sweep failed", "error", err)
						done = false
					}
					if err := job("domains", func() error { return domainsWorker.RunOnce(ctx) }); err != nil && ctx.Err() == nil {
						log.Error("domains sweep failed", "error", err)
						done = false
					}
					if done {
						lastCartSweep = time.Now()
					}
				}
			}
		}
	}()

	<-sig.Done()
	log.Info("shutting down coco-worker")
	if !jobs.close(25 * time.Second) {
		log.Warn("a job was still running and was cut")
	}
}
