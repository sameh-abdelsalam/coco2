package main

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"net/http/pprof" // #nosec G108 -- it only adds itself to the default mux, which nothing here serves (PROFILE_ADDR below)
	"os"
	"os/signal"
	"runtime/debug"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/redis/go-redis/v9"

	"coco/services/api/internal/adminnotify"
	"coco/services/api/internal/ads"
	"coco/services/api/internal/attention"
	"coco/services/api/internal/auth"
	"coco/services/api/internal/billing"
	"coco/services/api/internal/captcha"
	"coco/services/api/internal/carriers"
	carriersall "coco/services/api/internal/carriers/all"
	"coco/services/api/internal/carts"
	"coco/services/api/internal/catalog"
	"coco/services/api/internal/cocopay"
	"coco/services/api/internal/collections"
	"coco/services/api/internal/config"
	"coco/services/api/internal/customers"
	"coco/services/api/internal/damaged"
	"coco/services/api/internal/db"
	"coco/services/api/internal/discounts"
	"coco/services/api/internal/domains"
	"coco/services/api/internal/events"
	"coco/services/api/internal/importtemplates"
	"coco/services/api/internal/integrations"
	"coco/services/api/internal/mail"
	"coco/services/api/internal/managerauth"
	"coco/services/api/internal/mcp"
	"coco/services/api/internal/metachannels"
	"coco/services/api/internal/msglinks"
	"coco/services/api/internal/newsletter"
	"coco/services/api/internal/notify"
	"coco/services/api/internal/oldlinks"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/egypt"
	"coco/services/api/internal/platform/fairshare"
	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/platform/idempotency"
	"coco/services/api/internal/platform/logger"
	"coco/services/api/internal/platform/money"
	"coco/services/api/internal/platform/objectstore"
	"coco/services/api/internal/platform/ratelimit"
	"coco/services/api/internal/platformadmin"
	"coco/services/api/internal/platformwa"
	"coco/services/api/internal/pricing"
	"coco/services/api/internal/reports"
	"coco/services/api/internal/returns"
	"coco/services/api/internal/seo"
	"coco/services/api/internal/settings"
	"coco/services/api/internal/storefront"
	"coco/services/api/internal/storeimport"
	"coco/services/api/internal/storekeys"
	"coco/services/api/internal/team"
	"coco/services/api/internal/themes"
	"coco/services/api/internal/uploads"
	"coco/services/api/internal/webhooks"
	"coco/services/api/internal/whatsapp"
	"coco/services/api/migrations"
)

// apiPrefix is where the API is served (nginx sends /api/ here); the manager approval gate needs
// the same prefix to find the routes it protects.
const apiPrefix = "/api/v1"

func main() {
	cfg, err := config.Load()
	if err != nil {
		panic(err)
	}
	log := logger.New(cfg.AppEnv)
	log.Info("starting coco-api", "config", cfg.String())

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	pool, err := db.OpenPool(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Error("database connection failed", "error", err)
		os.Exit(1)
	}
	defer pool.Close()

	if err := db.MigrateUp(ctx, pool, migrations.FS); err != nil {
		log.Error("database migration failed", "error", err)
		os.Exit(1)
	}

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

	authStore := auth.NewPGStore(pool).WithStoreHost(cfg.StoreHost)
	limiter := ratelimit.NewRedisLimiter(rdb)
	// Fairness (plan C6): at most 4 bulk operations per store run at once
	// per server, so one store cannot hold the shared connections; the rest wait, none is refused.
	heavy := fairshare.NewPerStore(4, auth.TenantID).Middleware
	authHandler := auth.NewHandler(authStore, limiter, cfg.AppSecret, cfg.JWTTTL)
	platformwa.SetGraphURL(cfg.PlatformWAGraphURL)
	metachannels.SetGraphURL(cfg.PlatformWAGraphURL)
	platformWA := platformwa.New(cfg.PlatformWAPhoneID, cfg.MetaSystemToken)
	// Codes by email until Meta approves the WhatsApp code template (PLATFORM_WA_CODES=on then).
	accountMail := mail.NewSender(cfg.SMTPHost, cfg.SMTPPort, cfg.MailFrom, cfg.MailName)
	var codeMail auth.MailSender
	if !cfg.PlatformWACodes {
		codeMail = accountMail
	}
	authHandler.EnableSignup(auth.NewRedisSignupStore(rdb), platformWA, codeMail)
	authHandler.EnableEmailChange(accountMail)
	catalogStore := catalog.NewPGStore(pool)
	catalogHandler := catalog.NewHandler(catalogStore)
	catalogHandler.Heavy = heavy
	customersHandler := customers.NewHandler(customers.NewPGStore(pool))
	discountsStore := discounts.NewPGStore(pool)
	discountsHandler := discounts.NewHandler(discountsStore)
	ordersStore := orders.NewStore(pool)
	orders.SetLinkBase("https://" + cfg.BaseDomain)
	integrationsStore := integrations.NewPGStore(pool)
	ordersStore.SetCarrierBilling(integrationsStore) // shipping prices and carrier accounts (O5)
	ordersStore.SetPayURL(cfg.PayURL)
	orderPricer := pricing.NewOrderPricer()
	ordersStore.SetPricer(orderPricer) // dashboard orders are priced on the server (pricing phase 1)
	quoteHandler := pricing.NewHandler(pool, orderPricer)
	// It tells this process, on this server, what happened (APP_ADDR is checked in config).
	_, port, _ := net.SplitHostPort(cfg.AppAddr)
	payClient := cocopay.NewClient(cfg.CocoPayURL, cfg.CocoPayKey, "http://127.0.0.1:"+port+apiPrefix+"/webhooks/coco-pay")
	cocoPay := cocopay.NewHandler(pool, ordersStore, payClient, limiter)
	ordersHandler := orders.NewHandler(ordersStore)
	ordersHandler.Heavy = heavy
	integrationsHandler := integrations.NewHandler(integrationsStore)
	integrationsHandler.PayBlock = cocoPay.Block // a transfer is shown to customers only once a phone can confirm it
	collectionsStore := collections.NewPGStore(pool, ordersStore)
	collectionsHandler := collections.NewHandler(collectionsStore)
	returnsHandler := returns.NewHandler(returns.NewStore(pool, ordersStore)) // also gives orders the open cases (O6)
	damagedHandler := damaged.NewHandler(damaged.NewStore(pool))
	cartsHandler := carts.NewHandler(carts.NewStore(pool))
	adsHandler := ads.NewHandler(ads.NewStore(pool)).WithStoreHost(cfg.StoreHost)
	attentionHandler := attention.NewHandler(attention.NewStore(pool)) // "تحتاج تدخّلك" counts per page
	reportsHandler := reports.NewHandler(reports.NewStore(pool))       // home page and reports counted on the server
	settingsStore := settings.NewStore(pool)
	settingsHandler := settings.NewHandler(settingsStore)
	whatsappHandler := whatsapp.NewHandler(whatsapp.NewClient(cfg.WAAddr, cfg.WAToken), pool, cfg.CoCoDone)
	// Authenticator approval: a team member's sensitive action needs a code from a linked manager's
	// authenticator app; with none linked only the owner may do it (no PIN since 2026-11-26).
	managerStore, err := managerauth.NewStore(pool, cfg.AppSecret)
	if err != nil {
		log.Error("manager approval setup failed", "error", err)
		os.Exit(1)
	}
	managerGate := managerauth.NewGate(managerStore, apiPrefix+"/admin")
	managerHandler := managerauth.NewHandler(managerStore)
	teamHandler := team.NewHandler(pool)
	// Any store, in any language, reaches CoCo Orders with its key (storefront plan S1).
	storeKeys := storekeys.NewStore(pool)
	storeKeys.AllowPlatform(cfg.StoreHost)    // the platform host itself (intro site, /m/, /pay/)
	storeKeys.ServeSubdomains(cfg.BaseDomain) // every store at <slug>.<BaseDomain>
	storeKeysHandler := storekeys.NewHandler(storeKeys)
	// The merchant's own domain for the store (custom domains, migration 0031).
	domainStore, err := domains.NewStore(pool, cfg.AppSecret)
	if err != nil {
		log.Error("domains setup failed", "error", err)
		os.Exit(1)
	}
	// Shipping companies connected with the merchant's own accounts (fixes plan step 16). A company
	// is listed only once its adapter is registered here.
	carrierSealer, err := carriers.NewSealer(cfg.AppSecret)
	if err != nil {
		log.Error("carriers setup failed", "error", err)
		os.Exit(1)
	}
	// The companies are shown to merchants for the owner's live trials (owner, 2026-11-29).
	carriersHandler := carriers.NewHandler(pool, carriersall.Registry(), carriers.NewStore(pool, carrierSealer)).
		WithRemitter(func(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID string, arrived, fees money.Piasters, ref, by string) error {
			return collectionsStore.RemitOrderTx(ctx, tx, tid, orderID, arrived, fees, ref, orders.Actor{Name: by})
		})
	carriersHandler.SetHooks(cfg.PublicURL, cfg.AppSecret)
	if cfg.CarrierDelivers {
		carriersHandler.OnDelivered(ordersStore.DeliveredByCarrier)
	}
	carriersHandler.SetOrders(func(ctx context.Context, tid uuid.UUID, id string) (carriers.ShipOrder, error) {
		o, err := ordersStore.Get(ctx, tid, id)
		if err != nil {
			return carriers.ShipOrder{}, err
		}
		return carriers.ShipOrder{ID: o.ID, Number: o.OrderNumber, Name: o.CustomerName, Phone: o.CustomerPhone, Governorate: o.CustomerGovernorate,
			Area: o.CustomerArea, Address: o.CustomerAddress, Notes: o.Notes, Status: o.DeliveryStatus, Items: o.ItemsCount, COD: o.MoneySummary.DueOnDelivery}, nil
	})
	domainStore.ServeSubdomains(cfg.BaseDomain)
	domainsHandler := domains.NewHandler(domainStore, cfg.DomainTarget)
	oldLinks := oldlinks.NewStore(pool) // addresses of a store's previous website, answered by seo
	// The stores' door: catalog, carts and orders for any store (storefront plan S2).
	// The design CSS and section images may load only from the store host and the image storage.
	themes.AllowCSSHosts(cfg.StoreHost, cfg.Images.PublicURL)
	themeDesigns := themes.NewDesigns(pool)
	themesHandler := themes.NewHandler(themeDesigns).WithStoreHost(cfg.StoreHost)
	aiTokens := mcp.NewTokens(pool) // the AI tools a merchant connected
	storefrontSvc := storefront.NewService(pool, catalogStore, settingsStore, integrationsStore, discountsStore, ordersStore).WithThemes(themeDesigns, cfg.StoreHost)
	themeDesigns.SetChecker(storefrontSvc.CheckDesign)
	themeDesigns.SetPageChecker(storefrontSvc.CheckPage)
	storefrontHandler := storefront.NewHandler(storefrontSvc, limiter).WithCheck(captcha.New(rdb))
	newsletterHandler := newsletter.NewHandler(pool, limiter)
	// Product and category images in Cloudflare R2 (storefront plan S1b); off until configured.
	var imageStore uploads.Putter
	var imageDeleter billing.ObjectDeleter
	var chatFiles metachannels.Files
	if cfg.Images.Ready() {
		client, err := objectstore.New(cfg.Images.Endpoint, cfg.Images.Bucket, cfg.Images.AccessKey, cfg.Images.SecretKey)
		if err != nil {
			log.Error("image storage setup failed", "error", err)
			os.Exit(1)
		}
		imageStore, imageDeleter, chatFiles = client, client, client
	}
	uploadsHandler := uploads.NewHandler(imageStore, cfg.Images.PublicURL, pool)
	// Live dashboard stream: changes go through Redis; each server reads only the stores connected to it.
	events.Use(rdb)
	hub := events.NewHub(rdb)
	storefrontHandler.WithLive(hub)
	metaHandler, err := metachannels.NewHandler(pool, metachannels.Config{
		AppID: cfg.MetaAppID, AppSecret: cfg.MetaAppSecret,
		ConfigPages: cfg.MetaConfigPages, ConfigWhatsApp: cfg.MetaConfigWhatsApp, ConfigAds: cfg.MetaConfigAds,
		DashboardURL: cfg.PublicURL, ServerSecret: cfg.AppSecret, LinkBase: "https://" + cfg.BaseDomain,
		SystemToken: cfg.MetaSystemToken, SystemUserID: cfg.MetaSystemUserID,
	})
	if err != nil {
		log.Error("meta channels", "err", err)
		os.Exit(1)
	}
	metaHandler.WithLimiter(limiter)
	if chatFiles != nil {
		metaHandler.WithMedia(chatFiles, cfg.Images.PublicURL)
	}
	go hub.Run(ctx, log)
	mailer := mail.NewSender(cfg.SMTPHost, cfg.SMTPPort, cfg.MailFrom, cfg.MailName)
	// Platform admins get an email for every new store, paid subscription and design request.
	adminMail := adminnotify.New(mailer, cfg.PlatformAdmins, log)
	authHandler.OnNewStore(func(store, slug, owner, phone string) {
		adminMail.Notify("متجر جديد على المنصة", "المتجر: "+store+" ("+slug+")", "المالك: "+owner+" - "+phone)
		events.Publish(events.Platform, "stores.changed", nil)
	})
	billingStore := billing.NewStore(pool, cfg.SubscriptionPrice)
	billingStore.OnDelete(payClient.DeleteStore)
	cairo := egypt.Cairo
	billingStore.OnPaid(func(p billing.Paid) {
		adminMail.Notify("اشتراك مدفوع", "المتجر: "+p.Store, fmt.Sprintf("المبلغ: %.2f ج.م - %s", p.Amount, p.Method),
			"ساري حتى: "+p.Until.In(cairo).Format("2006-01-02"))
		if platformWA == nil || p.OwnerPhone == "" {
			return
		}
		// The owner's "subscription active" message, off the EasyKash callback's request.
		go func() {
			ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
			defer cancel()
			if err := platformWA.Paid(ctx, p.OwnerPhone, p.OwnerName, p.Store, strconv.FormatFloat(p.Amount, 'f', -1, 64), platformwa.Day(p.Until)); err != nil {
				log.Error("subscription paid message", "err", err)
			}
		}()
	})
	billingHandler := billing.NewHandler(billingStore,
		billing.EasyKash{APIKey: cfg.EasyKashAPIKey, HMACSecret: cfg.EasyKashHMACSecret}, cfg.PublicURL+"/settings/subscription", log).
		WithDesign(cfg.Images.PublicURL, adminMail)
	platformAdmin := platformadmin.NewHandler(platformadmin.NewAuth(pool, rdb, limiter,
		mailer, cfg.AppSecret, cfg.PlatformAdmins, cfg.PublicURL), billingStore, log)
	platformAdmin.Live(hub)
	platformAdmin.Images(imageDeleter)

	hookSealer, err := webhooks.NewSealer(cfg.AppSecret)
	if err != nil {
		log.Error("webhook secrets setup failed", "error", err)
		os.Exit(1)
	}

	r := chi.NewRouter()
	// The visitor's address from nginx (X-Real-IP, trusted only from this machine), so every
	// per-address limit counts per visitor, not per proxy.
	r.Use(httpx.RealIP)
	r.Use(middleware.RequestID)
	r.Use(middleware.Recoverer)
	r.Use(httpx.RequestLogger(log))

	r.Get("/healthz", func(w http.ResponseWriter, r *http.Request) {
		if err := pool.Ping(r.Context()); err != nil {
			httpx.Error(w, http.StatusServiceUnavailable, "db_down", "قاعدة البيانات غير متاحة.", nil)
			return
		}
		if err := rdb.Ping(r.Context()).Err(); err != nil {
			httpx.Error(w, http.StatusServiceUnavailable, "redis_down", "خدمة الذاكرة المؤقتة غير متاحة.", nil)
			return
		}
		httpx.JSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})

	cocoPay.PageRoute(r)                                                 // the customer's payment page, no login
	msglinks.NewHandler(pool, cfg.StoreHost, cfg.PayURL).PublicRoutes(r) // WhatsApp template buttons: /m/<token>
	// Let's Encrypt's check for a store's own domain (nginx sends it here from every domain).
	domainsHandler.ChallengeRoute(r)
	// robots.txt, sitemaps, and every store page with its search data in the head (nginx: deploy/ops/add-subdomains.sh)
	storeIndex := os.Getenv("STORE_INDEX_FILE")
	if storeIndex == "" {
		storeIndex = "/var/www/coco/web/store/index.html"
	}
	seo.NewHandler(pool, domainStore, cfg.StoreHost).WithPages(storefrontSvc, storeIndex).WithStore(storeKeys.ByHost).WithOldLinks(oldLinks).Routes(r)

	r.Route(apiPrefix, func(r chi.Router) {
		// No browser or proxy keeps an answer unless its route says so (public catalog, guides).
		r.Use(middleware.SetHeader("Cache-Control", "no-store"))
		r.Use(db.BusyGuard(pool)) // C7: a full database answers 503 + Retry-After, never a hang
		cocoPay.PublicRoutes(r)   // what the CoCo Pay server tells us
		// Ad tracking: short campaign links and the product feed the ad platforms read (no login).
		adsHandler.PublicRoutes(r)
		themesHandler.SpecRoute(r) // the theme contract: every identifier a theme can use
		// The merchant's own AI tool edits the store's look (MCP, its own token; design tools only).
		aiServer := mcp.NewServer(aiTokens, themeDesigns, catalogStore, cfg.StoreHost).WithLimiter(limiter).WithAssets(uploads.NewAssets(imageStore, cfg.Images.PublicURL, pool)).WithRenderer(storefrontSvc)
		aiServer.Routes(r)
		aiServer.DocsRoutes(r) // the public guide for any AI model: /ai/llms.txt (the page is cocoorders.com/ai)
		storefrontHandler.FeedRoute(r, func(ctx context.Context, slug string) (uuid.UUID, string, error) {
			var id uuid.UUID
			var name string
			err := pool.QueryRow(ctx, `SELECT id, name FROM tenants WHERE slug = $1 AND status = 'active'`, strings.ToLower(strings.TrimSpace(slug))).Scan(&id, &name)
			return id, name, err
		}, cfg.StoreHost)
		// New stores sign up with a code sent to the owner's email (the old open register route is gone).
		r.Post("/auth/signup/start", authHandler.SignupStart)
		r.Post("/auth/signup/verify", authHandler.SignupVerify)
		r.Post("/auth/password/start", authHandler.PasswordStart)
		r.Post("/auth/password/reset", authHandler.PasswordReset)
		carriersHandler.PublicRoutes(r) // status pushes from shipping companies (secret per store)
		// Meta's messages for every connected store (signed with the app secret; docs/15).
		metachannels.NewWebhook(pool, cfg.MetaAppSecret, cfg.MetaVerifyToken).PublicRoutes(r)
		billingHandler.PublicRoutes(r)             // EasyKash payment notices (signed, no login)
		r.Route("/platform", platformAdmin.Routes) // CoCo's own admin panel (own sign-in, internal/platformadmin)
		r.Post("/auth/login", authHandler.Login)
		r.Post("/auth/logout", authHandler.Logout)
		// The platform store opens a store from its link name (<StoreHost>/store/<slug>).
		storeKeysHandler.LookupRoute(r, limiter)

		// The stores' door: recognized by X-Store-Key, browsers only from the store's addresses.
		r.Route("/storefront", func(r chi.Router) {
			r.Use(storekeys.CORS)
			r.Use(storekeys.RequireStore(storekeys.Cached(storeKeys, 30*time.Second), limiter))
			storeKeysHandler.StorefrontRoutes(r)
			storefrontHandler.Routes(r)
			newsletterHandler.StorefrontRoutes(r)
		})

		r.Group(func(r chi.Router) {
			r.Use(auth.RequireAuth(cfg.AppSecret))
			// A sign-in older than a password change, of a stopped member or a suspended store, stops here.
			live := r.With(auth.RequireLiveSignIn(authStore))
			live.Get("/auth/me", authHandler.Me)
			live.Get("/auth/profile", authHandler.GetProfile)
			live.Post("/auth/password/change", authHandler.ChangePassword)
			live.Post("/auth/email/change", authHandler.ChangeEmail)
			live.Post("/auth/email/confirm", authHandler.ConfirmEmail)
			r.Post("/auth/refresh", authHandler.Refresh) // checks the same itself
			// The dashboard reads this stream with fetch (EventSource cannot send the Authorization header).
			live.Get("/events", func(w http.ResponseWriter, r *http.Request) {
				c, _ := auth.ClaimsFromContext(r.Context())
				can := func(event, body string) bool {
					return events.Allowed(event, body, func(p string) bool { return auth.Can(r.Context(), p) })
				}
				hub.ServeSSE(auth.TenantID(r).String(), c.UserID, can, w, r)
			})

			r.Route("/admin", func(r chi.Router) {
				// A write sent again with the same Idempotency-Key gets the first answer back.
				r.Use(idempotency.Middleware(pool, auth.TenantID))
				// What each team member may do (auth.Permissions); the owner may do everything. First, so a
				// member without the permission never reaches (and never uses up) the manager code.
				r.Use(auth.RequirePermissions(authStore))
				// Every protected action (managerauth.Protected) stops here until it is approved.
				r.Use(managerGate.Middleware)
				// Every successful write is announced live ("<area>.changed"), so every page can follow it.
				r.Use(events.AnnounceWrites(auth.TenantID))
				managerHandler.Routes(r) // has its own owner-only group
				catalogHandler.Routes(r)
				customersHandler.Routes(r)
				newsletterHandler.Routes(r)
				discountsHandler.Routes(r)
				ordersHandler.Routes(r)
				quoteHandler.Routes(r)
				integrationsHandler.Routes(r)
				carriersHandler.ShipRoutes(r)              // shipments at a connected company (orders.fulfil)
				importtemplates.NewHandler(pool).Routes(r) // saved column mappings for import files
				collectionsHandler.Routes(r)
				returnsHandler.Routes(r)
				damagedHandler.Routes(r)
				cartsHandler.Routes(r)
				adsHandler.Routes(r) // ad tracking: events log, tests, performance, spend, links
				themesHandler.Routes(r)
				attentionHandler.Routes(r)
				reportsHandler.Routes(r)
				notify.NewHandler(pool).Routes(r)       // the bell: low stock, finished stock, store orders
				catalog.MovementsRoute(r, catalogStore) // the stock movement log
				settingsHandler.Routes(r)
				cocoPay.Routes(r)        // CoCo Pay phones: list, link, remove (owner)
				uploadsHandler.Routes(r) // product and category images (catalog.manage)
				oldlinks.NewHandler(oldLinks).Routes(r)
				storeimport.NewHandler(limiter).Routes(r) // products of the merchant's previous store, by its link
				metaHandler.InboxRoutes(r)                // WhatsApp, Messenger and Instagram chats (inbox.reply)

				r.Group(func(r chi.Router) {
					r.Use(auth.RequireRole("owner"))
					settingsHandler.SaveRoute(r)                    // the store's rules are the owner's
					themesHandler.DraftRoutes(r)                    // drafts: preview link, publish, discard, rollback
					themesHandler.PageRoutes(r)                     // landing pages
					themesHandler.PutRoute(r)                       // the store design: templates checked before saving
					whatsappHandler.Routes(r)                       // linking the store's number is the owner's
					whatsapp.NewLogHandler(pool).Routes(r)          // the message log: every message, its time and status
					teamHandler.Routes(r)                           // team members, permissions and performance
					storeKeysHandler.AdminRoutes(r)                 // store keys and allowed addresses open the store's data
					domainsHandler.Routes(r)                        // the store's own domain
					carriersHandler.Routes(r)                       // shipping companies with the merchant's own accounts
					webhooks.NewHandler(pool, hookSealer).Routes(r) // webhooks out to the store's own systems
					aiTokens.AdminRoutes(r)                         // connect or remove an AI tool
					billingHandler.OwnerRoutes(r)                   // the store's yearly subscription to CoCo
					metaHandler.OwnerRoutes(r)                      // connect WhatsApp, Messenger and Instagram
				})
			})
		})
	})

	// The server has more free memory than processor: clean memory a quarter as often, until 1 GB is used.
	debug.SetGCPercent(400)
	debug.SetMemoryLimit(1 << 30)

	if addr := os.Getenv("PROFILE_ADDR"); addr != "" { // the load tests ask what the processor is busy with
		go func() {
			log.Error("profile server", "error", http.ListenAndServe(addr, http.HandlerFunc(pprof.Profile)))
		}()
	}
	srv := &http.Server{
		Handler:           r,
		ReadHeaderTimeout: 10 * time.Second,
		// A slow or idle client never holds a connection for long (audit A5). No WriteTimeout: the
		// live-update stream (SSE) stays open.
		ReadTimeout: 60 * time.Second,
		IdleTimeout: 120 * time.Second,
	}
	ln, err := net.Listen("tcp", cfg.AppAddr)
	if err != nil {
		log.Error("http server error", "error", err)
		return
	}
	if err := serve(ctx, srv, ln, stopWait); err != nil {
		log.Error("http server error", "error", err)
	}
	log.Info("coco-api stopped")
}
