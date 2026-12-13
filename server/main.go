// Command server is the backend for stevecodeguy.com.
//
// It runs in its own container behind Caddy. Caddy handles HTTPS and the
// React site, and passes only these paths to this program:
//
//	GET  /api/health   is the server up, and which version is it
//	GET  /api/scan     check any public website's HTTPS and security headers
//	POST /hooks/mail   Forward Email sends every incoming email here
//
// And the "Sign in with GitHub" demo (see auth.go):
//
//	GET  /auth/github/login      send the visitor to GitHub to sign in
//	GET  /auth/github/callback   GitHub sends them back here
//	POST /auth/logout            sign out
//	GET  /api/me                 who is signed in (from the JWT)
//	GET  /api/auth/status        is sign-in switched on
//
// And the equipment check-out demo, which uses PostgreSQL (see equipment.go):
//
//	GET  /api/equipment                  what is in the yard, what is out
//	GET  /api/equipment/crews            who can check things out
//	POST /api/equipment/{id}/checkout    take something
//	POST /api/equipment/{id}/return      bring it back
//	POST /api/equipment/reset            back to the starting data
//
// Each email is saved as <dir>/<id>.json, and its attachments as normal
// files in <dir>/<id>/.
//
// It uses Go's standard library, plus one outside package: lib/pq, which
// lets Go talk to PostgreSQL.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"
)

// version is the git commit this program was built from. The Dockerfile
// sets it with: go build -ldflags "-X main.version=<commit>"
var version = "dev"

func main() {
	slog.SetDefault(slog.New(slog.NewTextHandler(os.Stdout, nil)))

	addr := envOr("LISTEN_ADDR", ":8080")
	mailDir := envOr("MAIL_DIR", "/data/mail")

	// One-off command instead of the server:
	//   docker compose exec server /server extract-attachments
	if len(os.Args) > 1 {
		if os.Args[1] != "extract-attachments" {
			slog.Error("unknown command; the only one is extract-attachments", "command", os.Args[1])
			os.Exit(2)
		}
		if err := extractAllAttachments(mailDir); err != nil {
			slog.Error("extract-attachments failed", "err", err)
			os.Exit(1)
		}
		return
	}

	// The "Webhook Signature Payload Verification Key" from Forward Email
	// (My Account → Domains → Settings). Without it we can't tell real
	// webhooks from fake ones, so refuse to start.
	webhookKey := strings.TrimSpace(os.Getenv("FORWARD_EMAIL_WEBHOOK_KEY"))
	if webhookKey == "" {
		slog.Error("FORWARD_EMAIL_WEBHOOK_KEY is not set; refusing to start")
		os.Exit(1)
	}

	if err := os.MkdirAll(mailDir, 0o700); err != nil {
		slog.Error("cannot create mail folder", "dir", mailDir, "err", err)
		os.Exit(1)
	}

	if err := removeUnfinished(mailDir); err != nil {
		slog.Warn("could not clear unfinished uploads", "dir", mailDir, "err", err)
	}

	hook := newMailHook([]byte(webhookKey), mailDir)

	// "Sign in with GitHub" demo. Optional: without these two settings
	// the site works as normal and the sign-in page says it's switched off.
	auth := newGithubAuth(
		strings.TrimSpace(os.Getenv("GITHUB_CLIENT_ID")),
		strings.TrimSpace(os.Getenv("GITHUB_CLIENT_SECRET")),
		envOr("PUBLIC_URL", "https://stevecodeguy.com"),
	)
	if !auth.configured() {
		slog.Info("GitHub sign-in is off: GITHUB_CLIENT_ID or GITHUB_CLIENT_SECRET is not set")
	}

	// Equipment demo. Also optional: without a database, only that demo is
	// switched off.
	equipment := newEquipmentDemo()

	srv := &http.Server{
		Addr:              addr,
		Handler:           newMux(hook, newScanner(), auth, equipment),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       120 * time.Second, // room for a 100 MB email
		WriteTimeout:      120 * time.Second,
		IdleTimeout:       120 * time.Second,
	}

	// "docker stop" sends SIGTERM. Finish the requests already running
	// (up to 20 seconds) instead of cutting them off mid-email.
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	if dbHost := os.Getenv("DB_HOST"); dbHost != "" {
		// In the background, so a slow or broken database can't delay email.
		go equipment.run(ctx, dbHost, os.Getenv("POSTGRES_PASSWORD"))
	} else {
		slog.Info("equipment demo is off: DB_HOST is not set")
	}

	go func() {
		<-ctx.Done()
		slog.Info("shutting down")
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()
		if err := srv.Shutdown(shutdownCtx); err != nil {
			slog.Error("shutdown", "err", err)
		}
	}()

	slog.Info("listening", "addr", addr, "version", version, "mail_dir", mailDir)
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		slog.Error("server stopped", "err", err)
		os.Exit(1)
	}
}

// newMux lists every path the server answers. Anything else gets 404,
// and a wrong method (like GET /hooks/mail) gets 405.
func newMux(hook *mailHook, scan *scanner, auth *githubAuth, equipment *equipmentDemo) *http.ServeMux {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", handleHealth)
	mux.Handle("GET /api/scan", scan)
	mux.Handle("POST /hooks/mail", hook)
	mux.HandleFunc("GET /auth/github/login", auth.handleLogin)
	mux.HandleFunc("GET /auth/github/callback", auth.handleCallback)
	mux.HandleFunc("POST /auth/logout", auth.handleLogout)
	mux.HandleFunc("GET /api/me", auth.handleMe)
	mux.HandleFunc("GET /api/auth/status", auth.handleStatus)
	mux.HandleFunc("GET /api/equipment", equipment.guard(equipment.handleList))
	mux.HandleFunc("GET /api/equipment/crews", equipment.guard(equipment.handleCrews))
	mux.HandleFunc("GET /api/equipment/history", equipment.guard(equipment.handleHistory))
	mux.HandleFunc("POST /api/equipment/{id}/checkout", equipment.guard(equipment.handleCheckOut))
	mux.HandleFunc("POST /api/equipment/{id}/return", equipment.guard(equipment.handleReturn))
	mux.HandleFunc("POST /api/equipment/reset", equipment.guard(equipment.handleReset))
	return mux
}

// handleHealth answers {"status":"ok","version":"<commit>"}. The deploy job
// reads the version to prove the new server is the one running.
func handleHealth(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	json.NewEncoder(w).Encode(map[string]string{"status": "ok", "version": version})
}

func envOr(name, fallback string) string {
	if v := os.Getenv(name); v != "" {
		return v
	}
	return fallback
}
