// Command server is the backend for stevecodeguy.com.
//
// It runs in its own container behind Caddy. Caddy handles HTTPS and the
// React site, and passes only these paths to this program:
//
//	GET  /api/health   is the server up, and which version is it
//	GET  /api/scan     check any public website's HTTPS and security headers
//	POST /hooks/mail   Forward Email sends every incoming email here
//
// Each email is saved as <dir>/<id>.json, and its attachments as normal
// files in <dir>/<id>/.
//
// It uses only Go's standard library.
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

	hook := &mailHook{
		key:     []byte(webhookKey),
		dir:     mailDir,
		maxBody: defaultMaxBody,
		slots:   make(chan struct{}, maxConcurrentMail),
	}

	srv := &http.Server{
		Addr:              addr,
		Handler:           newMux(hook, newScanner()),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       120 * time.Second, // room for a 100 MB email
		WriteTimeout:      120 * time.Second,
		IdleTimeout:       120 * time.Second,
	}

	// "docker stop" sends SIGTERM. Finish the requests already running
	// (up to 20 seconds) instead of cutting them off mid-email.
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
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
func newMux(hook *mailHook, scan *scanner) *http.ServeMux {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", handleHealth)
	mux.Handle("GET /api/scan", scan)
	mux.Handle("POST /hooks/mail", hook)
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
