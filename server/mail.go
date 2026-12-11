package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

// defaultMaxBody caps one webhook request at 64 MB.
//
// Forward Email puts attachments in the JSON as arrays of numbers, which
// makes them several times bigger than the file. So the webhook URL is set
// up with ?attachments=false. The complete original email, attachments
// included, still arrives in the "raw" field.
const defaultMaxBody = 64 << 20

// mailHook receives emails from Forward Email and saves each one to disk.
//
// What Forward Email does with our answer (from their FAQ):
//   - 200: delivered, done.
//   - 403 or 404: the sender gets a bounce. So we never send those.
//   - anything else, or no answer within 30 seconds: they try again later,
//     for days. So we answer 200 only after the email is safely on disk.
type mailHook struct {
	key     []byte // shared secret, used to check X-Webhook-Signature
	dir     string // folder the emails are saved in
	maxBody int64  // largest request body we accept, in bytes
}

// incomingMail is the part of Forward Email's JSON that we read for the log.
// The whole request body is saved to disk unchanged, so nothing is lost.
type incomingMail struct {
	MessageID string `json:"messageId"`
	Subject   string `json:"subject"`
	From      struct {
		Text string `json:"text"` // like: Jane Doe <jane@example.com>
	} `json:"from"`
	Session struct {
		Recipient string `json:"recipient"` // which of our addresses got it
	} `json:"session"`
}

func (h *mailHook) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	// 1. Read the body, but never more than maxBody bytes.
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, h.maxBody))
	if err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			slog.Warn("mail webhook: body too large", "limit_bytes", h.maxBody)
			http.Error(w, "body too large", http.StatusRequestEntityTooLarge)
			return
		}
		slog.Warn("mail webhook: could not read body", "err", err)
		http.Error(w, "could not read body", http.StatusBadRequest)
		return
	}

	// 2. Check the signature BEFORE looking at anything in the body.
	// Anyone on the internet can POST here; only Forward Email has the key.
	if !validSignature(h.key, body, r.Header.Get("X-Webhook-Signature")) {
		slog.Warn("mail webhook: bad or missing signature",
			"client", r.Header.Get("X-Forwarded-For"))
		http.Error(w, "bad signature", http.StatusUnauthorized)
		return
	}

	// 3. Pull out a few fields for the log. If the JSON is somehow
	// unexpected, still save it: it is signed, so it really is our email.
	var m incomingMail
	if err := json.Unmarshal(body, &m); err != nil {
		slog.Warn("mail webhook: signed body is not the expected JSON; saving anyway", "err", err)
	}

	// 4. Save it. Only after this succeeds do we answer 200.
	path, duplicate, err := h.save(m.MessageID, body)
	if err != nil {
		slog.Error("mail webhook: could not save email", "err", err)
		http.Error(w, "could not save email", http.StatusInternalServerError)
		return
	}

	if duplicate {
		// Normal for a retry. If the subject or sender here don't match the
		// saved file, someone reused a Message-ID; the first copy was kept.
		slog.Warn("mail received again; kept the copy already saved",
			"from", m.From.Text,
			"to", m.Session.Recipient,
			"subject", m.Subject,
			"file", path)
	} else {
		slog.Info("mail received",
			"from", m.From.Text,
			"to", m.Session.Recipient,
			"subject", m.Subject,
			"file", path)
	}

	// Your own logic for each email goes here. Keep it quick (Forward Email
	// waits at most 30 seconds), or hand slow work to a goroutine or job.

	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	io.WriteString(w, "ok\n")
}

// validSignature reports whether header is the HMAC-SHA256 of body made
// with key, written as hex. This is how Forward Email signs webhooks
// (helpers/on-data-mx.js in their open-source code).
func validSignature(key, body []byte, header string) bool {
	got, err := hex.DecodeString(strings.TrimSpace(header))
	if err != nil || len(got) != sha256.Size {
		return false
	}
	mac := hmac.New(sha256.New, key)
	mac.Write(body)
	// hmac.Equal takes the same time whether the first byte or the last
	// byte differs, so an attacker can't guess the signature bit by bit.
	return hmac.Equal(got, mac.Sum(nil))
}

// save writes body to <dir>/<name>.json and returns the file's path.
//
// The name comes from the email's Message-ID (a unique ID every email
// carries). When Forward Email retries the same email, it maps to the same
// file, which already exists, so nothing is written and duplicate is true.
// The first copy is never replaced: the sender chooses the Message-ID, so
// someone could reuse one to try to overwrite an email we already have.
// The name is a hash, so nothing a sender writes can end up in a file path.
//
// The body is written to a temporary file first and then renamed. A
// rename is all-or-nothing, so a crash halfway never leaves half an email.
func (h *mailHook) save(messageID string, body []byte) (path string, duplicate bool, err error) {
	id := messageID
	if id == "" {
		id = string(body) // no Message-ID: fall back to the content itself
	}
	sum := sha256.Sum256([]byte(id))
	path = filepath.Join(h.dir, hex.EncodeToString(sum[:16])+".json")

	if _, err := os.Stat(path); err == nil {
		return path, true, nil // already saved: keep the first copy
	}

	tmp, err := os.CreateTemp(h.dir, ".incoming-*")
	if err != nil {
		return "", false, fmt.Errorf("create temp file: %w", err)
	}
	defer os.Remove(tmp.Name()) // does nothing once the rename has happened

	if _, err := tmp.Write(body); err != nil {
		tmp.Close()
		return "", false, fmt.Errorf("write: %w", err)
	}
	if err := tmp.Sync(); err != nil { // make sure it's really on disk
		tmp.Close()
		return "", false, fmt.Errorf("sync: %w", err)
	}
	if err := tmp.Close(); err != nil {
		return "", false, fmt.Errorf("close: %w", err)
	}
	if err := os.Rename(tmp.Name(), path); err != nil {
		return "", false, fmt.Errorf("rename: %w", err)
	}
	return path, false, nil
}
