package main

import (
	"crypto/subtle"
	"encoding/json"
	"net/http"
	"regexp"
	"strings"
)

// Internal HTTP API used only by the CoCo Orders API (localhost, bearer token).
//
//	GET    /healthz                       -> 200 "ok" (no token)
//	POST   /v1/stores/{tenant}/link       -> {"qr": "..."} or {"linked": true}
//	GET    /v1/stores/{tenant}            -> status
//	DELETE /v1/stores/{tenant}            -> logs the number out
//	POST   /v1/stores/{tenant}/messages   {"phone","text","ref"} -> 202 queued
var tenantRe = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)

func newAPI(cfg config, m *manager) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte("ok")) })

	mux.HandleFunc("POST /v1/stores/{tenant}/link", func(w http.ResponseWriter, r *http.Request) {
		qr, linked, err := m.startLink(r.PathValue("tenant"))
		if err != nil {
			fail(w, http.StatusBadGateway, err)
			return
		}
		if linked {
			reply(w, http.StatusOK, map[string]any{"linked": true})
			return
		}
		reply(w, http.StatusOK, map[string]any{"qr": qr})
	})

	mux.HandleFunc("GET /v1/stores/{tenant}", func(w http.ResponseWriter, r *http.Request) {
		reply(w, http.StatusOK, m.status(r.PathValue("tenant")))
	})

	mux.HandleFunc("DELETE /v1/stores/{tenant}", func(w http.ResponseWriter, r *http.Request) {
		if err := m.unlink(r.Context(), r.PathValue("tenant")); err != nil {
			fail(w, http.StatusInternalServerError, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})

	mux.HandleFunc("POST /v1/stores/{tenant}/messages", func(w http.ResponseWriter, r *http.Request) {
		var body sendJob
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, err)
			return
		}
		body.Text = strings.TrimSpace(body.Text)
		phone, err := normalizePhone(body.Phone)
		if err != nil {
			fail(w, http.StatusBadRequest, errBadPhone)
			return
		}
		if body.Text == "" {
			fail(w, http.StatusBadRequest, errEmptyText)
			return
		}
		body.Phone = phone
		s := m.get(r.PathValue("tenant"))
		if s == nil || !s.client.IsLoggedIn() {
			fail(w, http.StatusConflict, errNoSession)
			return
		}
		if err := s.sender.enqueue(body); err != nil {
			fail(w, http.StatusTooManyRequests, err)
			return
		}
		reply(w, http.StatusAccepted, map[string]any{"queued": true, "position": s.sender.queued()})
	})

	return auth(cfg.Token, mux)
}

func auth(token string, next http.Handler) http.Handler {
	want := []byte("Bearer " + token)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/healthz" {
			if subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")), want) != 1 {
				fail(w, http.StatusUnauthorized, errUnauthorized)
				return
			}
			if t := r.PathValue("tenant"); t == "" && strings.HasPrefix(r.URL.Path, "/v1/stores/") {
				// PathValue is filled only after routing; validate from the path instead.
				parts := strings.Split(strings.TrimPrefix(r.URL.Path, "/v1/stores/"), "/")
				if !tenantRe.MatchString(parts[0]) {
					fail(w, http.StatusBadRequest, errBadTenant)
					return
				}
			}
		}
		next.ServeHTTP(w, r)
	})
}

type apiError string

func (e apiError) Error() string { return string(e) }

const (
	errUnauthorized = apiError("unauthorized")
	errBadTenant    = apiError("invalid store id")
	errEmptyText    = apiError("message text is required")
)

func reply(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func fail(w http.ResponseWriter, code int, err error) {
	reply(w, code, map[string]string{"error": err.Error()})
}
