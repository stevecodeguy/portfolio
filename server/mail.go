package main

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"net/http"
	"net/netip"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// Anyone on the internet can send an upload here, and whether it is real can
// only be known once it has fully arrived. These limits stop strangers from
// using up the places real email needs.
const (
	maxUploads        = 20               // uploads arriving at the same time
	uploadsPerVisitor = 4                // of those, from any one address
	uploadTime        = 60 * time.Second // how long one upload may take

	// Uploads wait on disk and use almost no memory. Reading a finished
	// email does use memory (up to defaultMaxBody twice), and the server only
	// has 1 GB, so real emails are handled one at a time.
	maxConcurrentMail = 1
	mailTurnWait      = 20 * time.Second // how long an email waits for its turn

	// All saved email together. The server's disk is 24 GB. When this is
	// reached, new email is refused until some is deleted by hand.
	defaultMaxStored = 5 << 30 // 5 GB
)

// defaultMaxBody caps one webhook request at 100 MB.
//
// Forward Email puts attachments in the JSON as arrays of numbers, which
// makes them several times bigger than the file. So the webhook URL is set
// up with ?attachments=false. The complete original email, attachments
// included, still arrives in the "raw" field, and extractAttachments turns
// them back into files. Forward Email accepts emails up to 50 MB
// (SMTP_MESSAGE_MAX_SIZE in their code). The JSON around one adds a little,
// plus separate copies of the email's text and HTML, so 100 MB leaves room.
const defaultMaxBody = 100 << 20

// mailHook receives emails from Forward Email and saves each one to disk.
//
// What Forward Email does with our answer (from their FAQ):
//   - 200: delivered, done.
//   - 403 or 404: the sender gets a bounce. So we never send those.
//   - anything else, or no answer within 30 seconds: they try again later,
//     for days. So we answer 200 only after the email is safely on disk.
type mailHook struct {
	key       []byte // shared secret, used to check X-Webhook-Signature
	dir       string // folder the emails are saved in
	maxBody   int64  // largest request body we accept, in bytes
	maxStored int64  // most saved email to keep in dir, in bytes; 0 means no limit

	uploads    *uploadLimiter // nil means no limit (used in tests)
	uploadTime time.Duration  // 0 means only the server's own time limit

	// slots limits how many emails are read into memory at once. Only email
	// with a correct signature takes one, so strangers can't use them up.
	// After turnWait without one, the answer is 429 ("too many requests"),
	// which Forward Email retries later. nil means no limit (used in tests).
	slots    chan struct{}
	turnWait time.Duration
}

// newMailHook returns the webhook with the real limits.
func newMailHook(key []byte, dir string) *mailHook {
	return &mailHook{
		key:        key,
		dir:        dir,
		maxBody:    defaultMaxBody,
		maxStored:  defaultMaxStored,
		uploads:    &uploadLimiter{active: map[string]int{}},
		uploadTime: uploadTime,
		slots:      make(chan struct{}, maxConcurrentMail),
		turnWait:   mailTurnWait,
	}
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
	Raw string `json:"raw"` // the complete original email, attachments included
}

func (h *mailHook) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	client := clientIP(r)
	conn := http.NewResponseController(w)

	// Before answering, Go waits for the rest of a small upload that wasn't
	// read. When refusing one, give it a second to arrive and then hang up,
	// so a stranger who sends it very slowly can't keep us waiting.
	hurry := func() { conn.SetReadDeadline(time.Now().Add(time.Second)) }

	// 1. No signature, or something that can't be one: refuse before reading
	// anything. Anyone can POST here; only Forward Email has the key.
	signature, ok := parseSignature(r.Header.Get("X-Webhook-Signature"))
	if !ok {
		slog.Warn("mail webhook: bad or missing signature", "client", client)
		hurry()
		http.Error(w, "bad signature", http.StatusUnauthorized)
		return
	}

	// 2. Take one of the upload places, or ask the sender to come back later.
	if h.uploads != nil {
		visitor := visitorKey(client)
		if !h.uploads.start(visitor) {
			slog.Warn("mail webhook: too many uploads at once; asked sender to retry", "client", client)
			hurry()
			askToRetry(w, http.StatusTooManyRequests, "busy, try again later")
			return
		}
		defer h.uploads.done(visitor)
	}

	// 3. Write the body to a temporary file, never more than maxBody bytes,
	// and work out its signature on the way past.
	tmp, err := os.CreateTemp(h.dir, incomingPrefix+"*")
	if err != nil {
		slog.Error("mail webhook: could not create a temporary file", "err", err)
		hurry()
		http.Error(w, "could not save email", http.StatusInternalServerError)
		return
	}
	defer os.Remove(tmp.Name()) // does nothing once save has renamed it
	defer tmp.Close()           // does nothing if save has closed it

	if h.uploadTime > 0 {
		conn.SetReadDeadline(time.Now().Add(h.uploadTime))
	}
	mac := hmac.New(sha256.New, h.key)
	_, err = io.Copy(io.MultiWriter(tmp, mac), http.MaxBytesReader(w, r.Body, h.maxBody))
	if err != nil {
		var tooBig *http.MaxBytesError
		var onDisk *os.PathError
		hurry()
		switch {
		case errors.As(err, &tooBig):
			slog.Warn("mail webhook: body too large", "limit_bytes", h.maxBody, "client", client)
			http.Error(w, "body too large", http.StatusRequestEntityTooLarge)
		case errors.As(err, &onDisk):
			slog.Error("mail webhook: could not write to disk", "err", err)
			http.Error(w, "could not save email", http.StatusInternalServerError)
		default:
			slog.Warn("mail webhook: could not read body", "err", err, "client", client)
			http.Error(w, "could not read body", http.StatusBadRequest)
		}
		return
	}
	if h.uploadTime > 0 {
		conn.SetReadDeadline(time.Time{}) // it has all arrived: stop the clock
	}

	// 4. Check the signature BEFORE looking at anything in the body.
	// hmac.Equal takes the same time whether the first byte or the last
	// byte differs, so an attacker can't guess the signature bit by bit.
	if !hmac.Equal(signature, mac.Sum(nil)) {
		slog.Warn("mail webhook: bad or missing signature", "client", client)
		http.Error(w, "bad signature", http.StatusUnauthorized)
		return
	}

	// 5. It's real. Wait for a turn, then read it into memory.
	if !h.waitForTurn(r.Context()) {
		slog.Warn("mail webhook: busy; asked sender to retry", "client", client)
		askToRetry(w, http.StatusTooManyRequests, "busy, try again later")
		return
	}
	if h.slots != nil {
		defer func() { <-h.slots }()
	}
	body, err := os.ReadFile(tmp.Name())
	if err != nil {
		slog.Error("mail webhook: could not read the temporary file", "err", err)
		http.Error(w, "could not save email", http.StatusInternalServerError)
		return
	}

	// 6. Pull out a few fields for the log. If the JSON is somehow
	// unexpected, still save it: it is signed, so it really is our email.
	var m incomingMail
	if err := json.Unmarshal(body, &m); err != nil {
		slog.Warn("mail webhook: signed body is not the expected JSON; saving anyway", "err", err)
	}

	// 7. Save it. Only after this succeeds do we answer 200.
	path, duplicate, err := h.save(m.MessageID, body, tmp)
	if errors.Is(err, errMailFolderFull) {
		slog.Error("mail webhook: the mail folder is full, so email is being refused; delete old email to make room",
			"limit_bytes", h.maxStored, "from", m.From.Text, "subject", m.Subject)
		askToRetry(w, http.StatusServiceUnavailable, "mail storage is full, try again later")
		return
	}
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
		// 8. Save each attachment as its own file, in a folder next to the
		// .json file. This is a convenience: the .json already holds the
		// whole email, so if it fails we log it and still answer 200. It
		// can be re-run later with "/server extract-attachments".
		attachments := 0
		if m.Raw != "" {
			n, err := extractAttachments(m.Raw, strings.TrimSuffix(path, ".json"))
			if err != nil {
				slog.Warn("mail webhook: could not extract attachments; the full email is still in the .json file",
					"file", path, "err", err)
			}
			attachments = n
		}

		slog.Info("mail received",
			"from", m.From.Text,
			"to", m.Session.Recipient,
			"subject", m.Subject,
			"file", path,
			"attachments", attachments)
	}

	// Your own logic for each email goes here. Keep it quick (Forward Email
	// waits at most 30 seconds), or hand slow work to a goroutine or job.

	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	io.WriteString(w, "ok\n")
}

// parseSignature reads the X-Webhook-Signature header: the HMAC-SHA256 of the
// body, written as hex. This is how Forward Email signs webhooks
// (helpers/on-data-mx.js in their open-source code). ok is false if it
// can't be one at all.
func parseSignature(header string) (signature []byte, ok bool) {
	got, err := hex.DecodeString(strings.TrimSpace(header))
	return got, err == nil && len(got) == sha256.Size
}

// askToRetry answers with an error that Forward Email tries again after.
func askToRetry(w http.ResponseWriter, status int, message string) {
	w.Header().Set("Retry-After", "30")
	http.Error(w, message, status)
}

// waitForTurn takes a slot, waiting up to turnWait for one. It returns false
// if none came free or the sender gave up.
func (h *mailHook) waitForTurn(ctx context.Context) bool {
	if h.slots == nil {
		return true
	}
	select { // a free slot is taken at once
	case h.slots <- struct{}{}:
		return true
	default:
	}
	ctx, cancel := context.WithTimeout(ctx, h.turnWait)
	defer cancel()
	select {
	case h.slots <- struct{}{}:
		return true
	case <-ctx.Done():
		return false
	}
}

// uploadLimiter counts the uploads arriving right now, in total and from
// each visitor.
type uploadLimiter struct {
	mu     sync.Mutex
	total  int
	active map[string]int
}

// start takes a place and returns true, or returns false if there is none.
// Every start that returned true needs a done.
func (u *uploadLimiter) start(visitor string) bool {
	u.mu.Lock()
	defer u.mu.Unlock()
	if u.total >= maxUploads || u.active[visitor] >= uploadsPerVisitor {
		return false
	}
	u.total++
	u.active[visitor]++
	return true
}

func (u *uploadLimiter) done(visitor string) {
	u.mu.Lock()
	defer u.mu.Unlock()
	u.total--
	u.active[visitor]--
	if u.active[visitor] == 0 {
		delete(u.active, visitor) // so the map can't grow without end
	}
}

// visitorKey is the address used to count one visitor's uploads. With IPv6,
// one home or server usually has a whole /64 block of addresses, so the
// block counts as one visitor.
func visitorKey(ip string) string {
	addr, err := netip.ParseAddr(ip)
	if err != nil || addr.Unmap().Is4() {
		return ip
	}
	block, err := addr.WithZone("").Prefix(64)
	if err != nil {
		return ip
	}
	return block.String()
}

// Names of files and folders that aren't finished yet. They start with a dot
// so they can't be mistaken for a saved email.
const (
	incomingPrefix    = ".incoming-"
	attachmentsPrefix = ".attachments-"
)

// removeUnfinished deletes what a crash or restart left half-done. Only call
// it when the server starts, before any email can arrive. Saved email is
// never touched.
func removeUnfinished(dir string) error {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return err
	}
	for _, e := range entries {
		if strings.HasPrefix(e.Name(), incomingPrefix) || strings.HasPrefix(e.Name(), attachmentsPrefix) {
			if err := os.RemoveAll(filepath.Join(dir, e.Name())); err != nil {
				return err
			}
		}
	}
	return nil
}

// storedBytes adds up the size of every saved email and attachment in dir.
// Unfinished files are left out, so strangers' uploads don't count.
func storedBytes(dir string) (int64, error) {
	var total int64
	err := filepath.WalkDir(dir, func(path string, e fs.DirEntry, err error) error {
		if err != nil {
			// An unfinished file can disappear while we look. That's fine.
			if errors.Is(err, fs.ErrNotExist) && path != dir {
				return nil
			}
			return err
		}
		if path != dir && strings.HasPrefix(e.Name(), ".") {
			if e.IsDir() {
				return fs.SkipDir
			}
			return nil
		}
		if e.IsDir() {
			return nil
		}
		info, err := e.Info()
		if err != nil {
			return err
		}
		total += info.Size()
		return nil
	})
	return total, err
}

var errMailFolderFull = errors.New("the mail folder is full")

// save moves the uploaded email in tmp to <dir>/<name>.json and returns the
// file's path. body is the same email, already read into memory.
//
// The name comes from the email's Message-ID (a unique ID every email
// carries). When Forward Email retries the same email, it maps to the same
// file, which already exists, so nothing is written and duplicate is true.
// The first copy is never replaced: the sender chooses the Message-ID, so
// someone could reuse one to try to overwrite an email we already have.
// The name is a hash, so nothing a sender writes can end up in a file path.
//
// A rename is all-or-nothing, so a crash halfway never leaves half an email.
func (h *mailHook) save(messageID string, body []byte, tmp *os.File) (path string, duplicate bool, err error) {
	id := messageID
	if id == "" {
		id = string(body) // no Message-ID: fall back to the content itself
	}
	sum := sha256.Sum256([]byte(id))
	path = filepath.Join(h.dir, hex.EncodeToString(sum[:16])+".json")

	if _, err := os.Stat(path); err == nil {
		return path, true, nil // already saved: keep the first copy
	}

	if h.maxStored > 0 {
		stored, err := storedBytes(h.dir)
		if err != nil {
			return "", false, fmt.Errorf("measure the mail folder: %w", err)
		}
		// Twice the size, because attachments are saved a second time as
		// normal files.
		if stored+2*int64(len(body)) > h.maxStored {
			return "", false, errMailFolderFull
		}
	}

	if err := tmp.Sync(); err != nil { // make sure it's really on disk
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
