package main

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"
)

// crlf joins lines with "\r\n", the line ending emails use.
func crlf(lines ...string) string {
	return strings.Join(lines, "\r\n")
}

// A made-up email with:
//   - a text + HTML body (nested parts, not attachments),
//   - a base64 attachment,
//   - a quoted-printable attachment with an encoded non-English name,
//   - an attachment whose name tries to escape the folder,
//   - an inline image (has a file name, so it is kept).
var testRaw = crlf(
	"From: Jane Doe <jane@example.com>",
	"To: steve@stevecodeguy.com",
	"Subject: Files",
	"Message-ID: <files@example.com>",
	"MIME-Version: 1.0",
	`Content-Type: multipart/mixed; boundary="outer"`,
	"",
	"--outer",
	`Content-Type: multipart/alternative; boundary="inner"`,
	"",
	"--inner",
	"Content-Type: text/plain; charset=utf-8",
	"",
	"Hello, see attached.",
	"--inner",
	"Content-Type: text/html; charset=utf-8",
	"",
	"<p>Hello, see attached.</p>",
	"--inner--",
	"",
	"--outer",
	`Content-Type: text/plain; name="report.txt"`,
	`Content-Disposition: attachment; filename="report.txt"`,
	"Content-Transfer-Encoding: base64",
	"",
	"VGhlIHF1YXJ0ZXJseSByZXBvcnQu", // "The quarterly report."
	"--outer",
	"Content-Type: text/plain; charset=utf-8",
	`Content-Disposition: attachment; filename="=?UTF-8?B?Y2Fmw6kudHh0?="`, // "café.txt"
	"Content-Transfer-Encoding: quoted-printable",
	"",
	"caf=C3=A9 au lait",
	"--outer",
	"Content-Type: application/octet-stream",
	`Content-Disposition: attachment; filename="../../etc/passwd"`,
	"",
	"not really a password file",
	"--outer",
	"Content-Type: image/png",
	`Content-Disposition: inline; filename="logo.png"`,
	"Content-Transfer-Encoding: base64",
	"",
	"iVBORw0KGgo=", // the first 8 bytes of every PNG file
	"--outer--",
	"",
)

// listFiles returns the file names in dir, sorted.
func listFiles(t *testing.T, dir string) []string {
	t.Helper()
	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, e := range entries {
		names = append(names, e.Name())
	}
	sort.Strings(names)
	return names
}

func readFile(t *testing.T, path string) string {
	t.Helper()
	b, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func TestExtractAttachments(t *testing.T) {
	dest := filepath.Join(t.TempDir(), "email-id")

	n, err := extractAttachments(testRaw, dest)
	if err != nil {
		t.Fatal(err)
	}
	if n != 4 {
		t.Errorf("extracted %d attachments, want 4", n)
	}

	want := []string{"01-report.txt", "02-café.txt", "03-_.._etc_passwd", "04-logo.png"}
	got := listFiles(t, dest)
	if strings.Join(got, "|") != strings.Join(want, "|") {
		t.Fatalf("files = %q, want %q", got, want)
	}

	if s := readFile(t, filepath.Join(dest, "01-report.txt")); s != "The quarterly report." {
		t.Errorf("base64 attachment decoded to %q", s)
	}
	if s := readFile(t, filepath.Join(dest, "02-café.txt")); s != "café au lait" {
		t.Errorf("quoted-printable attachment decoded to %q", s)
	}
	if s := readFile(t, filepath.Join(dest, "04-logo.png")); s != "\x89PNG\r\n\x1a\n" {
		t.Errorf("binary attachment decoded to %q", s)
	}
}

func TestEmailWithoutAttachmentsMakesNoFolder(t *testing.T) {
	dir := t.TempDir()
	dest := filepath.Join(dir, "email-id")
	raw := crlf("From: a@example.com", "Subject: Hi", "", "Just text.", "")

	n, err := extractAttachments(raw, dest)
	if err != nil || n != 0 {
		t.Fatalf("got %d, %v; want 0, nil", n, err)
	}
	if _, err := os.Stat(dest); !os.IsNotExist(err) {
		t.Errorf("folder was created for an email with no attachments")
	}
	if left := listFiles(t, dir); len(left) != 0 {
		t.Errorf("left behind: %q", left)
	}
}

func TestDeepNestingIsRefused(t *testing.T) {
	raw := "From: a@example.com\r\n" + nestedMultipart(20) // 20 levels of parts inside parts

	if _, err := extractAttachments(raw, filepath.Join(t.TempDir(), "x")); err == nil {
		t.Error("expected an error for too-deep nesting")
	}
}

// nestedMultipart builds parts nested depth levels deep.
func nestedMultipart(depth int) string {
	if depth == 0 {
		return "Content-Type: text/plain\r\n\r\nbottom\r\n"
	}
	b := "b" + strings.Repeat("x", depth)
	return "Content-Type: multipart/mixed; boundary=" + b + "\r\n\r\n" +
		"--" + b + "\r\n" + nestedMultipart(depth-1) + "--" + b + "--\r\n"
}

func TestSafeFileName(t *testing.T) {
	tests := map[string]string{
		"report.pdf":         "report.pdf",
		"../../etc/passwd":   "_.._etc_passwd",
		`..\..\windows\file`: `_.._windows_file`,
		".bashrc":            "bashrc",
		"...":                "attachment",
		"":                   "attachment",
		"bad\nname\x00.txt":  "badname.txt",
		"  spaced.txt  ":     "spaced.txt",
	}
	for in, want := range tests {
		if got := safeFileName(in); got != want {
			t.Errorf("safeFileName(%q) = %q, want %q", in, got, want)
		}
	}

	long := strings.Repeat("é", 80) + ".pdf" // 164 bytes
	got := safeFileName(long)
	if len(got) > 100 || !strings.HasSuffix(got, ".pdf") || !strings.HasPrefix(got, "é") {
		t.Errorf("long name became %q (%d bytes)", got, len(got))
	}
}

// End to end: an email with attachments posted to the webhook ends up as
// a .json file plus a folder of attachments next to it.
func TestWebhookSavesAttachments(t *testing.T) {
	dir := t.TempDir()
	srv, _ := newTestServerIn(t, dir, 1<<20)

	body := webhookBody(t, "<files@example.com>", testRaw)
	resp := postMail(t, srv.URL, body, sign(testKey, body))
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want 200", resp.StatusCode)
	}

	files := savedFiles(t, dir)
	if len(files) != 1 {
		t.Fatalf("saved %d emails, want 1", len(files))
	}
	folder := strings.TrimSuffix(files[0], ".json")
	if got := listFiles(t, folder); len(got) != 4 {
		t.Errorf("attachments = %q, want 4 files", got)
	}
}

// A broken email must still be saved and answered with 200: the .json has
// everything, and Forward Email would otherwise retry it for days.
func TestWebhookKeepsEmailWhenAttachmentsFail(t *testing.T) {
	dir := t.TempDir()
	srv, _ := newTestServerIn(t, dir, 1<<20)

	body := webhookBody(t, "<broken@example.com>", brokenRaw)
	resp := postMail(t, srv.URL, body, sign(testKey, body))
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want 200", resp.StatusCode)
	}
	if n := len(savedFiles(t, dir)); n != 1 {
		t.Errorf("saved %d emails, want 1", n)
	}
}

// An email cut off in the middle of its parts.
var brokenRaw = crlf("From: a@example.com", `Content-Type: multipart/mixed; boundary="x"`, "", "--x", "no end")

// The broken email really is an error, and leaves no folders behind.
func TestBrokenEmailLeavesNothingBehind(t *testing.T) {
	dir := t.TempDir()

	n, err := extractAttachments(brokenRaw, filepath.Join(dir, "email-id"))
	if err == nil {
		t.Error("expected an error for a cut-off email")
	}
	if n != 0 {
		t.Errorf("saved %d, want 0", n)
	}
	if left := listFiles(t, dir); len(left) != 0 {
		t.Errorf("left behind: %q", left)
	}
}

// One attachment that can't be decoded must not cost the others.
func TestBadAttachmentIsSkippedOthersKept(t *testing.T) {
	raw := crlf(
		"From: a@example.com",
		`Content-Type: multipart/mixed; boundary="b"`,
		"",
		"--b",
		`Content-Disposition: attachment; filename="good.txt"`,
		"Content-Transfer-Encoding: base64",
		"",
		"Z29vZA==", // "good"
		"--b",
		`Content-Disposition: attachment; filename="bad.txt"`,
		"Content-Transfer-Encoding: base64",
		"",
		"Z29vZ", // 5 letters: no valid base64 ends like this
		"--b",
		`Content-Disposition: attachment; filename="also-good.txt"`,
		"",
		"plain text",
		"--b--",
		"",
	)
	dest := filepath.Join(t.TempDir(), "email-id")

	n, err := extractAttachments(raw, dest)
	if err == nil || !strings.Contains(err.Error(), "02-bad.txt") {
		t.Errorf("err = %v, want it to name 02-bad.txt", err)
	}
	if n != 2 {
		t.Errorf("saved %d, want 2", n)
	}
	got := listFiles(t, dest)
	if strings.Join(got, "|") != "01-good.txt|03-also-good.txt" {
		t.Errorf("files = %q", got)
	}
}

// Some senders add spaces inside base64 or leave off the "=" at the end.
func TestSloppyBase64StillDecodes(t *testing.T) {
	raw := crlf(
		"From: a@example.com",
		`Content-Type: multipart/mixed; boundary="b"`,
		"",
		"--b",
		`Content-Disposition: attachment; filename="spaces.txt"`,
		"Content-Transfer-Encoding: base64",
		"",
		"aGVs bG8g  ", // "hello " with spaces mixed in
		"d29y bGQ=\t",
		"--b",
		`Content-Disposition: attachment; filename="no-padding.txt"`,
		"Content-Transfer-Encoding: BASE64",
		"",
		"aGk", // "hi" without its "="
		"--b--",
		"",
	)
	dest := filepath.Join(t.TempDir(), "email-id")

	if _, err := extractAttachments(raw, dest); err != nil {
		t.Fatal(err)
	}
	if s := readFile(t, filepath.Join(dest, "01-spaces.txt")); s != "hello world" {
		t.Errorf("spaces.txt = %q", s)
	}
	if s := readFile(t, filepath.Join(dest, "02-no-padding.txt")); s != "hi" {
		t.Errorf("no-padding.txt = %q", s)
	}
}

func TestExtractAllAttachments(t *testing.T) {
	dir := t.TempDir()
	body := webhookBody(t, "<files@example.com>", testRaw)
	if err := os.WriteFile(filepath.Join(dir, "old-email.json"), []byte(body), 0o600); err != nil {
		t.Fatal(err)
	}

	if err := extractAllAttachments(dir); err != nil {
		t.Fatal(err)
	}
	if got := listFiles(t, filepath.Join(dir, "old-email")); len(got) != 4 {
		t.Fatalf("attachments = %q, want 4 files", got)
	}

	// Running it again must leave the folder alone.
	if err := extractAllAttachments(dir); err != nil {
		t.Fatal(err)
	}
	if got := listFiles(t, filepath.Join(dir, "old-email")); len(got) != 4 {
		t.Errorf("after second run: %q", got)
	}
}

// webhookBody builds a Forward Email style JSON body around a raw email.
func webhookBody(t *testing.T, messageID, raw string) string {
	t.Helper()
	b, err := json.Marshal(map[string]any{
		"messageId": messageID,
		"subject":   "Files",
		"from":      map[string]string{"text": "Jane Doe <jane@example.com>"},
		"session":   map[string]string{"recipient": "steve@stevecodeguy.com"},
		"raw":       raw,
	})
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}
