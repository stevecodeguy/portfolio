package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// A made-up key and made-up emails. Never put the real key in this repo.
const testKey = "test-key-not-a-real-secret"

const testBody = `{"messageId":"<1234@example.com>","subject":"Hello","from":{"text":"Jane Doe <jane@example.com>"},"session":{"recipient":"steve@stevecodeguy.com"},"raw":"..."}`

func sign(key, body string) string {
	mac := hmac.New(sha256.New, []byte(key))
	mac.Write([]byte(body))
	return hex.EncodeToString(mac.Sum(nil))
}

// newTestServer returns the real routes, saving emails into a fresh
// temporary folder.
func newTestServer(t *testing.T) (*httptest.Server, string) {
	t.Helper()
	return newTestServerIn(t, t.TempDir(), 1024)
}

// newTestServerIn is newTestServer with a chosen folder and body limit.
func newTestServerIn(t *testing.T, dir string, maxBody int64) (*httptest.Server, string) {
	t.Helper()
	hook := &mailHook{key: []byte(testKey), dir: dir, maxBody: maxBody}
	srv := httptest.NewServer(newMux(hook, newScanner(), newGithubAuth("", "", "https://example.test"), newEquipmentDemo()))
	t.Cleanup(srv.Close)
	return srv, dir
}

func postMail(t *testing.T, url, body, signature string) *http.Response {
	t.Helper()
	req, err := http.NewRequest("POST", url+"/hooks/mail", strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/json")
	if signature != "" {
		req.Header.Set("X-Webhook-Signature", signature)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	return resp
}

// savedFiles lists the finished email files (not temporary ones).
func savedFiles(t *testing.T, dir string) []string {
	t.Helper()
	files, err := filepath.Glob(filepath.Join(dir, "*.json"))
	if err != nil {
		t.Fatal(err)
	}
	return files
}

func TestSignedEmailIsSavedExactly(t *testing.T) {
	srv, dir := newTestServer(t)

	resp := postMail(t, srv.URL, testBody, sign(testKey, testBody))
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want 200", resp.StatusCode)
	}

	files := savedFiles(t, dir)
	if len(files) != 1 {
		t.Fatalf("saved %d files, want 1", len(files))
	}
	got, err := os.ReadFile(files[0])
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != testBody {
		t.Errorf("saved file differs from the request body")
	}
}

func TestRejectsBadSignatures(t *testing.T) {
	tests := []struct {
		name      string
		body      string
		signature string
	}{
		{"no signature", testBody, ""},
		{"not hex", testBody, "not-a-signature"},
		{"signed with another key", testBody, sign("some-other-key", testBody)},
		{"body changed after signing", strings.Replace(testBody, "Hello", "Pay me", 1), sign(testKey, testBody)},
		{"signature cut short", testBody, sign(testKey, testBody)[:20]},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			srv, dir := newTestServer(t)

			resp := postMail(t, srv.URL, tc.body, tc.signature)
			if resp.StatusCode != http.StatusUnauthorized {
				t.Errorf("status = %d, want 401", resp.StatusCode)
			}
			if n := len(savedFiles(t, dir)); n != 0 {
				t.Errorf("saved %d files, want 0", n)
			}
		})
	}
}

// Forward Email retries until it gets a 200. A retry of the same email
// must not create a second file.
func TestRetryOfSameEmailKeepsOneFile(t *testing.T) {
	srv, dir := newTestServer(t)

	// A retry has a slightly different body (Forward Email adds a new
	// arrival time), but the same Message-ID.
	retryBody := strings.Replace(testBody, `"raw":"..."`, `"raw":"...retry"`, 1)

	postMail(t, srv.URL, testBody, sign(testKey, testBody))
	resp := postMail(t, srv.URL, retryBody, sign(testKey, retryBody))
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("retry status = %d, want 200", resp.StatusCode)
	}
	if n := len(savedFiles(t, dir)); n != 1 {
		t.Errorf("saved %d files, want 1", n)
	}
}

// The sender chooses the Message-ID. A different email that reuses one
// must not replace the email we already saved.
func TestReusedMessageIDDoesNotOverwrite(t *testing.T) {
	srv, dir := newTestServer(t)

	impostor := strings.Replace(testBody, "Hello", "Replaced!", 1)

	postMail(t, srv.URL, testBody, sign(testKey, testBody))
	resp := postMail(t, srv.URL, impostor, sign(testKey, impostor))
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want 200", resp.StatusCode)
	}

	files := savedFiles(t, dir)
	if len(files) != 1 {
		t.Fatalf("saved %d files, want 1", len(files))
	}
	got, err := os.ReadFile(files[0])
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != testBody {
		t.Errorf("first email was overwritten")
	}
}

func TestDifferentEmailsGetDifferentFiles(t *testing.T) {
	srv, dir := newTestServer(t)

	other := strings.Replace(testBody, "<1234@example.com>", "<5678@example.com>", 1)
	postMail(t, srv.URL, testBody, sign(testKey, testBody))
	postMail(t, srv.URL, other, sign(testKey, other))

	if n := len(savedFiles(t, dir)); n != 2 {
		t.Errorf("saved %d files, want 2", n)
	}
}

// A signed body that isn't the JSON we expect is still really from
// Forward Email, so it must be kept, not refused.
func TestSignedButOddBodyIsStillSaved(t *testing.T) {
	srv, dir := newTestServer(t)

	body := "this is not json"
	resp := postMail(t, srv.URL, body, sign(testKey, body))
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want 200", resp.StatusCode)
	}
	if n := len(savedFiles(t, dir)); n != 1 {
		t.Errorf("saved %d files, want 1", n)
	}
}

func TestTooLargeBodyIsRefused(t *testing.T) {
	srv, dir := newTestServer(t) // limit is 1024 bytes in tests

	big := `{"raw":"` + strings.Repeat("x", 2000) + `"}`
	resp := postMail(t, srv.URL, big, sign(testKey, big))
	if resp.StatusCode != http.StatusRequestEntityTooLarge {
		t.Errorf("status = %d, want 413", resp.StatusCode)
	}
	if n := len(savedFiles(t, dir)); n != 0 {
		t.Errorf("saved %d files, want 0", n)
	}
}

// If saving fails, Forward Email must hear an error (so it retries), and
// never a 200 or a 403/404 (which would bounce the email back to the sender).
func TestSaveFailureAsksForRetry(t *testing.T) {
	hook := &mailHook{key: []byte(testKey), dir: filepath.Join(t.TempDir(), "missing"), maxBody: 1024}
	srv := httptest.NewServer(newMux(hook, newScanner(), newGithubAuth("", "", "https://example.test"), newEquipmentDemo()))
	defer srv.Close()

	resp := postMail(t, srv.URL, testBody, sign(testKey, testBody))
	if resp.StatusCode != http.StatusInternalServerError {
		t.Errorf("status = %d, want 500", resp.StatusCode)
	}
}

func TestOnlyPostIsAllowed(t *testing.T) {
	srv, _ := newTestServer(t)

	resp, err := http.Get(srv.URL + "/hooks/mail")
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusMethodNotAllowed {
		t.Errorf("status = %d, want 405", resp.StatusCode)
	}
}

func TestHealthReportsVersion(t *testing.T) {
	srv, _ := newTestServer(t)

	resp, err := http.Get(srv.URL + "/api/health")
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()

	var got map[string]string
	if err := json.NewDecoder(resp.Body).Decode(&got); err != nil {
		t.Fatal(err)
	}
	if got["status"] != "ok" || got["version"] != version {
		t.Errorf("health = %v, want status ok and version %q", got, version)
	}
}

// When all slots are busy, the answer is 429, which Forward Email retries.
func TestBusyServerAsksForRetry(t *testing.T) {
	dir := t.TempDir()
	slots := make(chan struct{}, 1)
	slots <- struct{}{} // the only slot is taken
	hook := &mailHook{key: []byte(testKey), dir: dir, maxBody: 1024, slots: slots}
	srv := httptest.NewServer(newMux(hook, newScanner(), newGithubAuth("", "", "https://example.test"), newEquipmentDemo()))
	defer srv.Close()

	resp := postMail(t, srv.URL, testBody, sign(testKey, testBody))
	if resp.StatusCode != http.StatusTooManyRequests {
		t.Errorf("status = %d, want 429", resp.StatusCode)
	}
	if n := len(savedFiles(t, dir)); n != 0 {
		t.Errorf("saved %d files, want 0", n)
	}

	<-slots // free the slot: now it works
	resp = postMail(t, srv.URL, testBody, sign(testKey, testBody))
	if resp.StatusCode != http.StatusOK {
		t.Errorf("status after freeing = %d, want 200", resp.StatusCode)
	}
}
