package config

import (
	"strings"
	"testing"
)

func TestLoad(t *testing.T) {
	t.Run("missing required env", func(t *testing.T) {
		t.Setenv("APP_ENV", "production")
		t.Setenv("APP_SECRET", "")
		t.Setenv("DATABASE_URL", "")
		t.Setenv("REDIS_URL", "")
		if _, err := Load(); err == nil {
			t.Fatal("expected error when required env vars are missing")
		}
	})

	t.Run("short secret rejected outside development", func(t *testing.T) {
		t.Setenv("APP_ENV", "production")
		t.Setenv("APP_SECRET", "short")
		t.Setenv("DATABASE_URL", "postgres://localhost/coco")
		t.Setenv("REDIS_URL", "redis://localhost:6379/0")
		_, err := Load()
		if err == nil || !strings.Contains(err.Error(), "32 characters") {
			t.Fatalf("expected short secret error, got %v", err)
		}
	})

	t.Run("valid production config", func(t *testing.T) {
		t.Setenv("APP_ENV", "production")
		t.Setenv("APP_SECRET", "0123456789abcdef0123456789abcdef")
		t.Setenv("DATABASE_URL", "postgres://user:pass@localhost/coco")
		t.Setenv("REDIS_URL", "redis://:secret@localhost:6379/0")
		cfg, err := Load()
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if cfg.AppAddr != "127.0.0.1:8080" {
			t.Fatalf("unexpected default addr: %s", cfg.AppAddr)
		}
		if strings.Contains(cfg.String(), "0123456789abcdef") || strings.Contains(cfg.String(), "pass") {
			t.Fatalf("String() leaked secret: %s", cfg.String())
		}
	})
}

// The public addresses follow BASE_DOMAIN (cocoorders.com by default).
func TestBaseDomain(t *testing.T) {
	t.Setenv("APP_SECRET", "0123456789abcdef0123456789abcdef")
	t.Setenv("DATABASE_URL", "postgres://localhost/coco")
	t.Setenv("REDIS_URL", "redis://localhost:6379/0")
	t.Setenv("BASE_DOMAIN", "Example.com")
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.StoreHost != "example.com" || cfg.PublicURL != "https://dashboard.example.com" || cfg.PayURL != "https://example.com/pay/" || cfg.MailFrom != "no-reply@example.com" {
		t.Fatalf("addresses: %+v", cfg)
	}
}

// A negative price, a zero session life or an impossible mail port fails the start instead of
// quietly breaking payments, sign-ins or code emails.
func TestLoadRefusesImpossibleValues(t *testing.T) {
	t.Setenv("APP_SECRET", "0123456789abcdef0123456789abcdef")
	t.Setenv("DATABASE_URL", "postgres://u:p@localhost:5432/coco")
	t.Setenv("REDIS_URL", "redis://localhost:6379/0")
	for key, value := range map[string]string{
		"SUBSCRIPTION_PRICE_EGP": "-5",
		"JWT_TTL":                "0s",
		"SMTP_PORT":              "99999",
		"APP_ENV":                "prodution",
		"BASE_DOMAIN":            "https://cocoorders.com/path",
	} {
		t.Setenv(key, value)
		if _, err := Load(); err == nil || !strings.Contains(err.Error(), key) {
			t.Errorf("%s=%s: %v", key, value, err)
		}
		t.Setenv(key, "")
	}
}

func TestLoadRefusesGraphURLToStrangersInProduction(t *testing.T) {
	t.Setenv("APP_ENV", "production")
	t.Setenv("APP_SECRET", "0123456789abcdef0123456789abcdef")
	t.Setenv("DATABASE_URL", "postgres://localhost/coco")
	t.Setenv("REDIS_URL", "redis://localhost:6379/0")
	t.Setenv("PLATFORM_WA_GRAPH_URL", "https://example.com")
	if _, err := Load(); err == nil || !strings.Contains(err.Error(), "PLATFORM_WA_GRAPH_URL") {
		t.Fatalf("graph URL to a stranger accepted: %v", err)
	}
	t.Setenv("PLATFORM_WA_GRAPH_URL", "http://127.0.0.1:8096")
	if _, err := Load(); err != nil {
		t.Fatalf("loopback fake graph refused: %v", err)
	}
}
