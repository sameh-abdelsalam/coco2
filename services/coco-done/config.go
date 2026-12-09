package main

import (
	"log"
	"strconv"
	"time"
)

type config struct {
	Addr         string        // internal HTTP address (localhost only)
	Token        string        // shared secret the API sends as "Authorization: Bearer <token>"
	DatabaseURL  string        // sessions are kept in PostgreSQL, so a restart needs no new QR scan
	RedisURL     string        // customer replies and send results go to a Redis stream
	EventsStream string        // stream name read by the API
	MinGap       time.Duration // anti-ban: random pause between two messages of the same number
	MaxGap       time.Duration
}

func loadConfig() config {
	c := config{
		Addr:         env("WA_ADDR", "127.0.0.1:8090"),
		Token:        env("WA_TOKEN", ""),
		DatabaseURL:  env("DATABASE_URL", ""),
		RedisURL:     env("REDIS_URL", ""),
		EventsStream: env("WA_EVENTS_STREAM", "coco:whatsapp:events"),
		MinGap:       seconds("WA_MIN_GAP_SECONDS", 4),
		MaxGap:       seconds("WA_MAX_GAP_SECONDS", 12),
	}
	if c.Token == "" || c.DatabaseURL == "" || c.RedisURL == "" {
		log.Fatal("WA_TOKEN, DATABASE_URL and REDIS_URL are required")
	}
	if c.MaxGap < c.MinGap {
		c.MaxGap = c.MinGap
	}
	return c
}

func seconds(key string, def int) time.Duration {
	n, err := strconv.Atoi(env(key, strconv.Itoa(def)))
	if err != nil || n < 0 {
		n = def
	}
	return time.Duration(n) * time.Second
}
