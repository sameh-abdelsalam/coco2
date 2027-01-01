package config

import (
	"errors"
	"fmt"
	"net"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"
)

// Config holds all runtime configuration loaded from environment variables.
type Config struct {
	AppEnv      string
	AppAddr     string
	AppSecret   string
	DatabaseURL string
	RedisURL    string
	SMTPHost    string
	SMTPPort    int
	MailFrom    string
	MailName    string
	WAAddr      string
	WAToken     string
	// CoCoDone turns the unofficial WhatsApp service back on (COCO_DONE=on). Off by default: CoCo Orders
	// sends through official Meta numbers only (owner, 2026-12-08); the code is parked, not deleted.
	CoCoDone bool
	// CarrierDelivers lets a linked shipping company's "delivered" move the order (CARRIER_DELIVERS=on).
	// Off until a real shipment proved the companies' amounts (owner, 2026-12-25).
	CarrierDelivers bool
	// Meta app (WhatsApp Cloud API, Messenger, Instagram): webhook signature secret and subscription token.
	MetaAppSecret   string
	MetaVerifyToken string
	// Meta app id and its Facebook Login for Business configurations (pages + Instagram, WhatsApp
	// Embedded Signup) for the merchant's «ربط» buttons.
	MetaAppID          string
	MetaConfigPages    string
	MetaConfigWhatsApp string
	MetaConfigAds      string
	// CoCo's own Meta system user and its permanent token: every WhatsApp call uses it (docs/15).
	MetaSystemToken  string
	MetaSystemUserID string
	// CoCo's own WhatsApp number that sends merchants their codes and subscription messages (docs/15).
	PlatformWAPhoneID  string
	PlatformWAGraphURL string // tests only: a fake Graph API for the platform number and store channels (E2E, load test)
	PlatformWACodes    bool   // PLATFORM_WA_CODES=on: codes on WhatsApp (after Meta approves the template); else by email
	// EasyKash (the yearly subscription paid to CoCo): API key and HMAC secret from its
	// integration settings; paying answers "not available" while either is empty.
	EasyKashAPIKey     string
	EasyKashHMACSecret string
	// SubscriptionPrice is the yearly price in EGP (SUBSCRIPTION_PRICE_EGP, default 10000).
	SubscriptionPrice int
	// PlatformAdmins are the emails that may sign in to the platform admin panel (PLATFORM_ADMIN_EMAILS,
	// comma separated); empty lets nobody in.
	PlatformAdmins []string
	JWTTTL         time.Duration
	// BaseDomain is CoCo Orders' own domain (BASE_DOMAIN): the intro page at its root, every store at <slug>.<domain>,
	// the dashboard at dashboard.<domain>. The addresses below default from it.
	BaseDomain string
	// PublicURL is the dashboard's public address (fonts used by emails).
	PublicURL string
	// PayURL is where customers open their payment page (orders.SetPayURL).
	PayURL string
	// The CoCo Pay server (internal/cocopay): where it listens, and its ADMIN_KEY. Empty: no payment page opens.
	CocoPayURL, CocoPayKey string
	// StoreHost is the host under which every store opens as <slug>.<host> (the platform's own store build); the
	// store routes accept browser calls from it for any store without per-store setup.
	StoreHost string
	// DomainTarget is the host a merchant's own domain points at (CNAME, or A to its addresses). It
	// stays out of the Cloudflare proxy, which refuses other accounts' domains (error 1014), so the
	// rest of BASE_DOMAIN can be proxied.
	DomainTarget string
	// Custom domains (internal/domains): where the worker writes each domain's certificate for
	// nginx, the ACME directory (Let's Encrypt by default; its staging directory for trials) and the
	// contact email of the platform's ACME account.
	CertDir       string
	ACMEDirectory string
	ACMEEmail     string
	// Images is the object storage for product and category images (Cloudflare R2, storefront
	// plan S1b). Uploads answer "not set up" while it is empty.
	Images ImagesConfig
}

// ImagesConfig points at the public R2 bucket that holds the stores' images.
type ImagesConfig struct {
	Endpoint  string // https://<account>.r2.cloudflarestorage.com
	AccessKey string
	SecretKey string
	Bucket    string
	PublicURL string // where browsers read the images, such as https://pub-....r2.dev
}

// Ready reports whether every value needed to upload is set.
func (c ImagesConfig) Ready() bool {
	return c.Endpoint != "" && c.AccessKey != "" && c.SecretKey != "" && c.Bucket != "" && c.PublicURL != ""
}

// Load reads configuration from environment variables and validates required values. A value set
// to something unreadable fails the start together with the required ones (audit A6: a typo used
// to fall back to the default unnoticed).
func Load() (Config, error) {
	var bad []string
	envInt := func(key string, fallback int) int {
		v := strings.TrimSpace(os.Getenv(key))
		if v == "" {
			return fallback
		}
		n, err := strconv.Atoi(v)
		if err != nil {
			bad = append(bad, key+" is not a whole number")
			return fallback
		}
		return n
	}
	envDuration := func(key string, fallback time.Duration) time.Duration {
		v := strings.TrimSpace(os.Getenv(key))
		if v == "" {
			return fallback
		}
		d, err := time.ParseDuration(v)
		if err != nil {
			bad = append(bad, key+" is not a duration such as 720h")
			return fallback
		}
		return d
	}

	base := strings.ToLower(envOr("BASE_DOMAIN", "cocoorders.com"))
	cfg := Config{
		BaseDomain:         base,
		AppEnv:             envOr("APP_ENV", "development"),
		AppAddr:            envOr("APP_ADDR", "127.0.0.1:8080"),
		AppSecret:          strings.TrimSpace(os.Getenv("APP_SECRET")),
		DatabaseURL:        strings.TrimSpace(os.Getenv("DATABASE_URL")),
		RedisURL:           strings.TrimSpace(os.Getenv("REDIS_URL")),
		SMTPHost:           envOr("SMTP_HOST", "127.0.0.1"),
		SMTPPort:           envInt("SMTP_PORT", 25),
		MailFrom:           envOr("MAIL_FROM", "no-reply@"+base),
		MailName:           envOr("MAIL_FROM_NAME", "CoCo Orders"),
		WAAddr:             envOr("WA_ADDR", "127.0.0.1:8090"),
		WAToken:            strings.TrimSpace(os.Getenv("WA_TOKEN")),
		CoCoDone:           os.Getenv("COCO_DONE") == "on",
		CarrierDelivers:    os.Getenv("CARRIER_DELIVERS") == "on",
		MetaAppSecret:      strings.TrimSpace(os.Getenv("META_APP_SECRET")),
		MetaVerifyToken:    strings.TrimSpace(os.Getenv("META_VERIFY_TOKEN")),
		MetaAppID:          os.Getenv("META_APP_ID"),
		MetaConfigPages:    os.Getenv("META_CONFIG_PAGES"),
		MetaConfigWhatsApp: os.Getenv("META_CONFIG_WHATSAPP"),
		MetaConfigAds:      os.Getenv("META_CONFIG_ADS"),
		MetaSystemToken:    strings.TrimSpace(os.Getenv("META_SYSTEM_TOKEN")),
		MetaSystemUserID:   os.Getenv("META_SYSTEM_USER_ID"),
		PlatformWAPhoneID:  os.Getenv("PLATFORM_WA_PHONE_ID"),
		PlatformWAGraphURL: os.Getenv("PLATFORM_WA_GRAPH_URL"),
		PlatformWACodes:    os.Getenv("PLATFORM_WA_CODES") == "on",
		EasyKashAPIKey:     strings.TrimSpace(os.Getenv("EASYKASH_API_KEY")),
		EasyKashHMACSecret: strings.TrimSpace(os.Getenv("EASYKASH_HMAC_SECRET")),
		SubscriptionPrice:  envInt("SUBSCRIPTION_PRICE_EGP", 10000),
		PlatformAdmins:     splitEmails(os.Getenv("PLATFORM_ADMIN_EMAILS")),
		JWTTTL:             envDuration("JWT_TTL", 30*24*time.Hour),
		PublicURL:          envOr("PUBLIC_URL", "https://dashboard."+base),
		PayURL:             envOr("PAY_URL", "https://"+base+"/pay/"),
		CocoPayURL:         strings.TrimSpace(os.Getenv("COCO_PAY_URL")),
		CocoPayKey:         strings.TrimSpace(os.Getenv("COCO_PAY_ADMIN_KEY")),
		StoreHost:          strings.ToLower(envOr("STORE_HOST", base)),
		DomainTarget:       strings.ToLower(envOr("DOMAIN_TARGET", "stores."+base)),
		CertDir:            envOr("CERT_DIR", "/var/lib/coco/certs"),
		ACMEDirectory:      envOr("ACME_DIRECTORY", ""),
		ACMEEmail:          envOr("ACME_EMAIL", ""),
		Images: ImagesConfig{
			Endpoint:  strings.TrimRight(envOr("R2_ENDPOINT", ""), "/"),
			AccessKey: envOr("R2_IMAGES_ACCESS_KEY_ID", ""),
			SecretKey: envOr("R2_IMAGES_SECRET_ACCESS_KEY", ""),
			Bucket:    envOr("R2_IMAGES_BUCKET", ""),
			PublicURL: strings.TrimRight(envOr("R2_IMAGES_PUBLIC_URL", ""), "/"),
		},
	}

	if strings.TrimSpace(cfg.AppSecret) == "" {
		bad = append(bad, "APP_SECRET is required")
	} else if cfg.AppEnv != "development" && len(cfg.AppSecret) < 32 {
		bad = append(bad, "APP_SECRET must be at least 32 characters outside development")
	}
	if strings.TrimSpace(cfg.DatabaseURL) == "" {
		bad = append(bad, "DATABASE_URL is required")
	}
	if strings.TrimSpace(cfg.RedisURL) == "" {
		bad = append(bad, "REDIS_URL is required")
	}
	if cfg.SubscriptionPrice <= 0 || cfg.SubscriptionPrice > 1_000_000 {
		bad = append(bad, "SUBSCRIPTION_PRICE_EGP must be between 1 and 1000000")
	}
	if cfg.JWTTTL <= 0 || cfg.JWTTTL > 366*24*time.Hour {
		bad = append(bad, "JWT_TTL must be more than 0 and at most 366 days")
	}
	if (cfg.CocoPayURL == "") != (cfg.CocoPayKey == "") {
		bad = append(bad, "COCO_PAY_URL and COCO_PAY_ADMIN_KEY go together")
	}
	if _, _, err := net.SplitHostPort(cfg.AppAddr); err != nil {
		bad = append(bad, "APP_ADDR must be host:port")
	}
	for key, v := range map[string]string{"PUBLIC_URL": cfg.PublicURL, "PAY_URL": cfg.PayURL} {
		u, err := url.Parse(v)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || u.User != nil {
			bad = append(bad, key+" must be an http(s) address")
		}
	}
	for key, v := range map[string]string{"STORE_HOST": cfg.StoreHost, "DOMAIN_TARGET": cfg.DomainTarget} {
		if v != "localhost" && !validHostname(v) {
			bad = append(bad, key+" must be a hostname")
		}
	}
	if cfg.ACMEDirectory != "" {
		u, err := url.Parse(cfg.ACMEDirectory)
		if err != nil || u.Scheme != "https" || u.Host == "" || u.User != nil {
			bad = append(bad, "ACME_DIRECTORY must be an https address")
		}
	}
	if cfg.Images.PublicURL != "" {
		u, err := url.Parse(cfg.Images.PublicURL)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || u.User != nil {
			bad = append(bad, "R2_IMAGES_PUBLIC_URL must be an http(s) address")
		}
	}
	if cfg.SMTPPort < 1 || cfg.SMTPPort > 65535 {
		bad = append(bad, "SMTP_PORT must be between 1 and 65535")
	}
	if cfg.AppEnv != "development" && cfg.AppEnv != "production" {
		bad = append(bad, "APP_ENV must be development or production")
	}
	if !validHostname(cfg.BaseDomain) {
		bad = append(bad, "BASE_DOMAIN must be a hostname such as cocoorders.com")
	}
	if cfg.PlatformWAGraphURL != "" {
		u, err := url.Parse(cfg.PlatformWAGraphURL)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
			bad = append(bad, "PLATFORM_WA_GRAPH_URL must be an http(s) address")
		} else if cfg.AppEnv == "production" && u.Hostname() != "graph.facebook.com" &&
			u.Hostname() != "127.0.0.1" && u.Hostname() != "localhost" && u.Hostname() != "::1" {
			// The system token rides on these calls: in production they may only go to Meta
			// itself, or to a loopback fake in a load test.
			bad = append(bad, "PLATFORM_WA_GRAPH_URL in production must be Meta or loopback")
		}
	}
	if len(bad) > 0 {
		return Config{}, errors.New(strings.Join(bad, "; "))
	}
	return cfg, nil
}

func splitEmails(v string) []string {
	var out []string
	for _, e := range strings.Split(v, ",") {
		if e = strings.ToLower(strings.TrimSpace(e)); e != "" {
			out = append(out, e)
		}
	}
	return out
}

func envOr(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

// String redacts secrets for safe logging.
func (c Config) String() string {
	return fmt.Sprintf("env=%s addr=%s smtp=%s:%d wa=%s images=%t", c.AppEnv, c.AppAddr, c.SMTPHost, c.SMTPPort, c.WAAddr, c.Images.Ready())
}

func validHostname(h string) bool {
	if h == "" || len(h) > 253 || strings.ContainsAny(h, "/:@_ ") {
		return false
	}
	for _, label := range strings.Split(h, ".") {
		if label == "" || len(label) > 63 || label[0] == '-' || label[len(label)-1] == '-' {
			return false
		}
		for _, r := range label {
			if !(r >= 'a' && r <= 'z' || r >= '0' && r <= '9' || r == '-') {
				return false
			}
		}
	}
	return strings.Contains(h, ".")
}
