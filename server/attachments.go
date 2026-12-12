package main

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"mime"
	"mime/multipart"
	"mime/quotedprintable"
	"net/mail"
	"net/textproto"
	"os"
	"path/filepath"
	"strings"
	"unicode"
	"unicode/utf8"
)

// An email is made of "parts": the text, the HTML version, and one part per
// attachment. Parts can contain more parts (for example "text + HTML" inside
// "message + attachments"). This is the MIME standard, and Go's standard
// library can read it.

// maxMIMEDepth limits how deeply parts may be nested. Real emails use 2 or 3
// levels; the limit stops a crafted email from making us recurse forever.
const maxMIMEDepth = 10

// maxAttachments is how many files are saved from one email. A crafted email
// could hold a million tiny ones, and each uses a whole block of disk. The
// rest are still inside the saved .json file.
const maxAttachments = 100

// extractAttachments reads the original email (Forward Email's "raw" field)
// and saves each attachment as a normal file in the folder dest, named
// "01-photo.png", "02-report.pdf" and so on. It returns how many files it
// saved. If there are none, no folder is created.
//
// The files are written into a temporary folder first, which is renamed to
// dest at the end, so a half-written folder never appears.
//
// A broken attachment doesn't cost the others: it is skipped, and the ones
// that could be read are still saved. The returned error then says what
// went wrong, and the count says how many files were saved anyway.
func extractAttachments(raw, dest string) (int, error) {
	msg, err := mail.ReadMessage(strings.NewReader(raw))
	if err != nil {
		return 0, fmt.Errorf("read email: %w", err)
	}

	tmp, err := os.MkdirTemp(filepath.Dir(dest), attachmentsPrefix+"*")
	if err != nil {
		return 0, fmt.Errorf("create temp folder: %w", err)
	}
	defer os.RemoveAll(tmp) // does nothing once the rename has happened

	w := &attachmentWriter{dir: tmp}
	walkErr := w.walk(textproto.MIMEHeader(msg.Header), msg.Body, 0)
	err = errors.Join(append([]error{walkErr}, w.skipped...)...)

	if w.saved == 0 {
		return 0, err
	}
	if renameErr := os.Rename(tmp, dest); renameErr != nil {
		return 0, fmt.Errorf("rename folder: %w", renameErr)
	}
	return w.saved, err
}

type attachmentWriter struct {
	dir     string  // where to write the files
	number  int     // attachments seen so far; used to number the files
	saved   int     // files actually written
	skipped []error // attachments that couldn't be decoded, and why
}

// walk looks at one part of the email. If it holds other parts, it looks at
// each of them in turn. If it is an attachment, it saves it.
func (w *attachmentWriter) walk(h textproto.MIMEHeader, body io.Reader, depth int) error {
	if depth > maxMIMEDepth {
		return errors.New("email parts are nested too deeply")
	}

	// A missing or broken Content-Type means plain text (the MIME default).
	mediaType, params, err := mime.ParseMediaType(h.Get("Content-Type"))
	if err != nil {
		mediaType, params = "text/plain", nil
	}

	if strings.HasPrefix(mediaType, "multipart/") {
		boundary := params["boundary"]
		if boundary == "" {
			return errors.New("multipart section without a boundary")
		}
		parts := multipart.NewReader(body, boundary)
		for {
			// NextRawPart leaves the content exactly as sent; we decode
			// it ourselves in save, the same way for every encoding.
			part, err := parts.NextRawPart()
			if err == io.EOF {
				return nil
			}
			if err != nil {
				return fmt.Errorf("read part: %w", err)
			}
			if err := w.walk(part.Header, part, depth+1); err != nil {
				return err
			}
		}
	}

	name := attachmentName(h, mediaType, params)
	if name == "" {
		return nil // the email's text or HTML, not an attachment
	}
	return w.save(name, h.Get("Content-Transfer-Encoding"), body)
}

// attachmentName returns the file name the sender gave a part, or "" if the
// part is not an attachment.
func attachmentName(h textproto.MIMEHeader, mediaType string, typeParams map[string]string) string {
	disposition, dispParams, _ := mime.ParseMediaType(h.Get("Content-Disposition"))

	name := dispParams["filename"] // Content-Disposition: attachment; filename="a.pdf"
	if name == "" {
		name = typeParams["name"] // older style: Content-Type: application/pdf; name="a.pdf"
	}

	// Names with non-English letters often arrive encoded, like
	// "=?UTF-8?B?0J7RgtGH0ZHRgi5wZGY=?=". Decode them when we can.
	if decoded, err := new(mime.WordDecoder).DecodeHeader(name); err == nil {
		name = decoded
	}

	if name == "" && disposition == "attachment" {
		if mediaType == "message/rfc822" {
			return "attached-email.eml" // a whole email attached to this one
		}
		return "attachment"
	}
	return name
}

// save decodes one attachment and writes it to a new numbered file.
//
// If the attachment can't be decoded, its partial file is deleted, the
// problem is recorded in w.skipped, and nil is returned so the other
// attachments still get saved. Only disk problems are returned as errors.
func (w *attachmentWriter) save(name, encoding string, body io.Reader) error {
	if w.number >= maxAttachments {
		return fmt.Errorf("more than %d attachments; the rest were left out", maxAttachments)
	}
	w.number++
	path := filepath.Join(w.dir, fmt.Sprintf("%02d-%s", w.number, safeFileName(name)))

	// Attachments are usually sent as base64: binary data written as
	// letters and digits so it can travel inside a text email.
	var content io.Reader
	switch strings.ToLower(strings.TrimSpace(encoding)) {
	case "base64":
		// Some senders add spaces or leave off the "=" padding at the end.
		// Keep only real base64 letters, and decode without padding.
		content = base64.NewDecoder(base64.RawStdEncoding, base64Letters{body})
	case "quoted-printable":
		content = quotedprintable.NewReader(body)
	default: // "7bit", "8bit", "binary" or missing: already as-is
		content = body
	}

	f, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return fmt.Errorf("create %s: %w", filepath.Base(path), err)
	}
	if _, err := io.Copy(f, content); err != nil {
		f.Close()
		os.Remove(path)
		var pathErr *os.PathError
		if errors.As(err, &pathErr) {
			return fmt.Errorf("write %s: %w", filepath.Base(path), err) // a disk problem: stop
		}
		w.skipped = append(w.skipped, fmt.Errorf("skipped %s: %w", filepath.Base(path), err))
		return nil
	}
	if err := f.Sync(); err != nil {
		f.Close()
		return fmt.Errorf("sync %s: %w", filepath.Base(path), err)
	}
	if err := f.Close(); err != nil {
		return fmt.Errorf("close %s: %w", filepath.Base(path), err)
	}
	w.saved++
	return nil
}

// base64Letters passes on only the characters base64 uses (A-Z, a-z, 0-9,
// "+" and "/"). Line breaks, spaces and "=" padding are dropped.
type base64Letters struct{ r io.Reader }

func (b base64Letters) Read(p []byte) (int, error) {
	for {
		n, err := b.r.Read(p)
		kept := 0
		for _, c := range p[:n] {
			if 'A' <= c && c <= 'Z' || 'a' <= c && c <= 'z' || '0' <= c && c <= '9' || c == '+' || c == '/' {
				p[kept] = c
				kept++
			}
		}
		// Never return 0 bytes with no error: callers would think
		// nothing is happening. Read again instead.
		if kept > 0 || err != nil {
			return kept, err
		}
	}
}

// safeFileName turns a name chosen by the sender into one that is safe to
// use on disk. The sender controls this text, so a name like
// "../../etc/passwd" must never become a path outside the folder.
//   - "/" and "\" become "_", so the name can't point into another folder.
//   - Control characters (invisible ones like newlines) are removed.
//   - Dots and spaces at the start and end are removed, so no "..".
//   - Long names are shortened to 100 bytes, keeping the extension.
func safeFileName(name string) string {
	name = strings.Map(func(r rune) rune {
		switch {
		case r == '/' || r == '\\':
			return '_'
		case unicode.IsControl(r) || r == utf8.RuneError:
			return -1 // drop it
		}
		return r
	}, name)
	name = strings.Trim(name, ". ")
	if name == "" {
		name = "attachment"
	}

	const maxLen = 100
	if len(name) > maxLen {
		ext := filepath.Ext(name) // like ".pdf"
		if len(ext) > 20 {
			ext = "" // not a real extension
		}
		base := name[:maxLen-len(ext)]
		for !utf8.ValidString(base) { // don't cut a letter in half
			base = base[:len(base)-1]
		}
		name = base + ext
	}
	return name
}

// extractAllAttachments goes through every saved email in dir and extracts
// the attachments of any that don't have an attachment folder yet. It is
// for emails saved before attachment extraction existed, or whose
// extraction failed. Run it on the server with:
//
//	docker compose exec server /server extract-attachments
func extractAllAttachments(dir string) error {
	files, err := filepath.Glob(filepath.Join(dir, "*.json"))
	if err != nil {
		return err
	}
	for _, file := range files {
		dest := strings.TrimSuffix(file, ".json")
		if _, err := os.Stat(dest); err == nil {
			continue // already done
		}

		data, err := os.ReadFile(file)
		if err != nil {
			slog.Warn("cannot read saved email", "file", file, "err", err)
			continue
		}
		var m struct {
			Raw string `json:"raw"`
		}
		if err := json.Unmarshal(data, &m); err != nil || m.Raw == "" {
			slog.Warn("saved email has no raw message; skipping", "file", file)
			continue
		}

		n, err := extractAttachments(m.Raw, dest)
		if err != nil {
			slog.Warn("problem extracting attachments", "file", file, "saved", n, "err", err)
			continue
		}
		slog.Info("extracted attachments", "file", file, "attachments", n)
	}
	return nil
}
