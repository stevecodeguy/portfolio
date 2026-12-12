package main

// Tests for people trying to block the email webhook or fill the disk.

import (
	"bufio"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// newRealHookServer uses the same limits as the real server.
func newRealHookServer(t *testing.T) (*httptest.Server, *mailHook) {
	t.Helper()
	hook := newMailHook([]byte(testKey), t.TempDir())
	srv := httptest.NewServer(newMux(hook, newScanner(), newGithubAuth("", "", "https://example.test"), newEquipmentDemo()))
	t.Cleanup(srv.Close)
	return srv, hook
}

// startSlowUpload sends the start of a request that claims to be 1000 bytes
// and then stops. The signature looks real but isn't. The connection stays
// open until the test ends.
func startSlowUpload(t *testing.T, srv *httptest.Server, visitor string) net.Conn {
	t.Helper()
	conn, err := net.Dial("tcp", srv.Listener.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { conn.Close() })
	fmt.Fprintf(conn, "POST /hooks/mail HTTP/1.1\r\nHost: x\r\nX-Forwarded-For: %s\r\n"+
		"X-Webhook-Signature: %s\r\nContent-Length: 1000\r\n\r\n{", visitor, strings.Repeat("ab", 32))
	return conn
}

func postMailFrom(t *testing.T, srv *httptest.Server, visitor, body string) int {
	t.Helper()
	req, _ := http.NewRequest("POST", srv.URL+"/hooks/mail", strings.NewReader(body))
	req.Header.Set("X-Webhook-Signature", sign(testKey, body))
	req.Header.Set("X-Forwarded-For", visitor)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	return resp.StatusCode
}

// One stranger holding open as many slow uploads as they like must not stop
// real email from getting in.
func TestSlowUploadsDoNotBlockRealEmail(t *testing.T) {
	srv, _ := newRealHookServer(t)
	for range 30 {
		startSlowUpload(t, srv, "203.0.113.9")
	}
	time.Sleep(200 * time.Millisecond) // let the server start on them
	if got := postMailFrom(t, srv, "198.51.100.1", testBody); got != http.StatusOK {
		t.Fatalf("real email during slow uploads: status %d, want 200", got)
	}
}

// Past their share, the stranger is refused at once.
func TestUploadsPerVisitorAreLimited(t *testing.T) {
	srv, _ := newRealHookServer(t)
	for range uploadsPerVisitor {
		startSlowUpload(t, srv, "203.0.113.9")
	}
	time.Sleep(200 * time.Millisecond)
	conn := startSlowUpload(t, srv, "203.0.113.9")
	conn.SetReadDeadline(time.Now().Add(5 * time.Second))
	resp, err := http.ReadResponse(bufio.NewReader(conn), nil)
	if err != nil {
		t.Fatal(err)
	}
	if resp.StatusCode != http.StatusTooManyRequests {
		t.Errorf("status = %d, want 429", resp.StatusCode)
	}
}

// Without a signature there is no reason to read the upload at all.
func TestNoSignatureIsRefusedWithoutReading(t *testing.T) {
	srv, _ := newRealHookServer(t)
	conn, err := net.Dial("tcp", srv.Listener.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	fmt.Fprint(conn, "POST /hooks/mail HTTP/1.1\r\nHost: x\r\nContent-Length: 1000\r\n\r\n{")
	conn.SetReadDeadline(time.Now().Add(5 * time.Second))
	resp, err := http.ReadResponse(bufio.NewReader(conn), nil)
	if err != nil {
		t.Fatalf("no answer while the upload was unfinished: %v", err)
	}
	if resp.StatusCode != http.StatusUnauthorized {
		t.Errorf("status = %d, want 401", resp.StatusCode)
	}
}

// An upload that takes too long is dropped, its place is given back, and
// nothing is left on disk.
func TestStalledUploadIsDropped(t *testing.T) {
	srv, hook := newRealHookServer(t)
	hook.uploadTime = 300 * time.Millisecond
	for range uploadsPerVisitor {
		startSlowUpload(t, srv, "203.0.113.9")
	}
	time.Sleep(900 * time.Millisecond)
	if got := postMailFrom(t, srv, "203.0.113.9", testBody); got != http.StatusOK {
		t.Errorf("after the slow uploads timed out: status %d, want 200", got)
	}
	left, _ := filepath.Glob(filepath.Join(hook.dir, ".incoming-*"))
	if len(left) != 0 {
		t.Errorf("temporary files left behind: %v", left)
	}
}

// When the mail folder is full, the sender is asked to try again later, and
// nothing already saved is touched. 403 or 404 would bounce the email.
func TestFullMailFolderAsksForRetry(t *testing.T) {
	srv, hook := newRealHookServer(t)
	hook.maxStored = int64(len(testBody))*3 - 1 // room for one, not two

	if got := postMailFrom(t, srv, "198.51.100.1", testBody); got != http.StatusOK {
		t.Fatalf("first email: status %d, want 200", got)
	}
	second := strings.Replace(testBody, "<1234@", "<5678@", 1)
	if got := postMailFrom(t, srv, "198.51.100.1", second); got != http.StatusServiceUnavailable {
		t.Errorf("email over the limit: status %d, want 503", got)
	}
	if n := len(savedFiles(t, hook.dir)); n != 1 {
		t.Errorf("%d emails saved, want the first one only", n)
	}
	// A retry of the one we have needs no room, so it is still "got it".
	if got := postMailFrom(t, srv, "198.51.100.1", testBody); got != http.StatusOK {
		t.Errorf("retry of a saved email: status %d, want 200", got)
	}
}

// Attachments count towards the limit; unfinished uploads do not.
func TestStoredBytes(t *testing.T) {
	dir := t.TempDir()
	os.WriteFile(filepath.Join(dir, "a.json"), make([]byte, 100), 0o600)
	os.Mkdir(filepath.Join(dir, "a"), 0o700)
	os.WriteFile(filepath.Join(dir, "a", "01-photo.png"), make([]byte, 50), 0o600)
	os.WriteFile(filepath.Join(dir, ".incoming-1"), make([]byte, 999), 0o600)
	os.Mkdir(filepath.Join(dir, ".attachments-1"), 0o700)
	os.WriteFile(filepath.Join(dir, ".attachments-1", "x"), make([]byte, 999), 0o600)

	got, err := storedBytes(dir)
	if err != nil || got != 150 {
		t.Errorf("storedBytes = %d, %v; want 150", got, err)
	}

	if err := removeUnfinished(dir); err != nil {
		t.Fatal(err)
	}
	entries, _ := os.ReadDir(dir)
	if len(entries) != 2 {
		t.Errorf("after cleaning, %d entries are left, want a.json and a", len(entries))
	}
}

// Thousands of tiny attachments would each use a whole block of disk.
func TestTooManyAttachmentsStops(t *testing.T) {
	var raw strings.Builder
	raw.WriteString("From: a@example.com\r\nContent-Type: multipart/mixed; boundary=b\r\n\r\n")
	for range maxAttachments + 50 {
		raw.WriteString("--b\r\nContent-Disposition: attachment; filename=x\r\n\r\nhi\r\n")
	}
	raw.WriteString("--b--\r\n")
	dest := filepath.Join(t.TempDir(), "out")
	n, err := extractAttachments(raw.String(), dest)
	if n != maxAttachments || err == nil {
		t.Errorf("saved %d, err %v; want %d and an error saying some were left out", n, err, maxAttachments)
	}
}

func TestVisitorKeyGroupsIPv6(t *testing.T) {
	// One home or server usually owns a whole /64 of IPv6 addresses.
	if a, b := visitorKey("2001:db8:1:2::1"), visitorKey("2001:db8:1:2:ffff::9"); a != b {
		t.Errorf("same /64 gave %q and %q", a, b)
	}
	if a, b := visitorKey("203.0.113.1"), visitorKey("203.0.113.2"); a == b {
		t.Error("two IPv4 addresses were treated as one visitor")
	}
}
