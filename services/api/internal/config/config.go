package config

import (
	"errors"
	"fmt"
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
	JWTTTL      time.Duration
	// BaseDomain is koko's own domain (BASE_DOMAIN): the intro page and every store at its root,
	// the dashboard at dashboard.<domain>. The addresses below default from it.
	BaseDomain string
	// PublicURL is the dashboard's public address (fonts used by emails).
	PublicURL string
	// PayURL is where customers open their payment page (orders.SetPayURL).
	PayURL string
	// StoreHost serves every store at <host>/store/<slug> (the platform's own store build); the
	// store routes accept browser calls from it for any store without per-store setup.
	StoreHost string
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

// Load reads configuration from environment variables and validates required values.
func Load() (Config, error) {
	base := strings.ToLower(envOr("BASE_DOMAIN", "cocoorders.com"))
	cfg := Config{
		BaseDomain:    base,
		AppEnv:        envOr("APP_ENV", "development"),
		AppAddr:       envOr("APP_ADDR", "127.0.0.1:8080"),
		AppSecret:     os.Getenv("APP_SECRET"),
		DatabaseURL:   os.Getenv("DATABASE_URL"),
		RedisURL:      os.Getenv("REDIS_URL"),
		SMTPHost:      envOr("SMTP_HOST", "127.0.0.1"),
		SMTPPort:      envInt("SMTP_PORT", 25),
		MailFrom:      envOr("MAIL_FROM", "no-reply@"+base),
		MailName:      envOr("MAIL_FROM_NAME", "koko"),
		WAAddr:        envOr("WA_ADDR", "127.0.0.1:8090"),
		WAToken:       os.Getenv("WA_TOKEN"),
		JWTTTL:        envDuration("JWT_TTL", 30*24*time.Hour),
		PublicURL:     envOr("PUBLIC_URL", "https://dashboard."+base),
		PayURL:        envOr("PAY_URL", "https://"+base+"/pay/"),
		StoreHost:     strings.ToLower(envOr("STORE_HOST", base)),
		CertDir:       envOr("CERT_DIR", "/var/lib/koko/certs"),
		ACMEDirectory: envOr("ACME_DIRECTORY", ""),
		ACMEEmail:     envOr("ACME_EMAIL", ""),
		Images: ImagesConfig{
			Endpoint:  strings.TrimRight(envOr("R2_ENDPOINT", ""), "/"),
			AccessKey: envOr("R2_IMAGES_ACCESS_KEY_ID", ""),
			SecretKey: envOr("R2_IMAGES_SECRET_ACCESS_KEY", ""),
			Bucket:    envOr("R2_IMAGES_BUCKET", ""),
			PublicURL: strings.TrimRight(envOr("R2_IMAGES_PUBLIC_URL", ""), "/"),
		},
	}

	errs := append([]string(nil), badEnv...)
	badEnv = nil
	if strings.TrimSpace(cfg.AppSecret) == "" {
		errs = append(errs, "APP_SECRET is required")
	} else if cfg.AppEnv != "development" && len(cfg.AppSecret) < 32 {
		errs = append(errs, "APP_SECRET must be at least 32 characters outside development")
	}
	if strings.TrimSpace(cfg.DatabaseURL) == "" {
		errs = append(errs, "DATABASE_URL is required")
	}
	if strings.TrimSpace(cfg.RedisURL) == "" {
		errs = append(errs, "REDIS_URL is required")
	}
	if len(errs) > 0 {
		return Config{}, errors.New(strings.Join(errs, "; "))
	}
	return cfg, nil
}

func envOr(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

// badEnv lists variables set to a value that does not read (audit A6: a typo used to fall back to
// the default unnoticed); Load refuses to start with them.
var badEnv []string

func envInt(key string, fallback int) int {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return fallback
	}
	n, err := strconv.Atoi(v)
	if err != nil {
		badEnv = append(badEnv, key+" is not a whole number")
		return fallback
	}
	return n
}

func envDuration(key string, fallback time.Duration) time.Duration {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return fallback
	}
	d, err := time.ParseDuration(v)
	if err != nil {
		badEnv = append(badEnv, key+" is not a duration such as 720h")
		return fallback
	}
	return d
}

// String redacts secrets for safe logging.
func (c Config) String() string {
	return fmt.Sprintf("env=%s addr=%s smtp=%s:%d wa=%s images=%t", c.AppEnv, c.AppAddr, c.SMTPHost, c.SMTPPort, c.WAAddr, c.Images.Ready())
}
