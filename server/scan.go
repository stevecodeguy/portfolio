package main

// Website checks: GET /api/scan?url=example.com
//
// The Demos page lets a visitor check any website. A browser is not
// allowed to read another site's replies (a browser rule called CORS), so
// this server visits the site instead and reports what it found.
//
// Visiting any address a stranger types is risky: they could aim it at
// this server's private network, such as the other containers or the cloud
// provider's metadata service at 169.254.169.254. This is called SSRF
// (server-side request forgery). So:
//
//   - Only http and https, only ports 80 and 443, no "user:password@".
//   - Every connection is checked at the moment it is made: the IP address
//     must be public. Checking then, not when the name is first looked up,
//     also stops a name that points somewhere public at first and somewhere
//     private a second later. Redirects go through the same check.
//   - Only GET requests: a check never sends data to the site.
//   - A few requests per check, short timeouts, at most 1 MB read per reply.
//   - At most 3 checks at once, and 10 per visitor every 10 minutes.

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

const (
	maxConcurrentScans = 3
	scansPerVisitor    = 10               // the website shows this limit;
	scanWindow         = 10 * time.Minute // change WebsiteCheck.tsx too
	scanTimeout        = 25 * time.Second
	maxScanRead        = 1 << 20 // 1 MB
	userAgent          = "stevecodeguy-site-check/1.0 (+https://stevecodeguy.com/website-check)"
)

// errBlocked means a connection was refused because the address is not a
// public one on port 80 or 443.
var errBlocked = errors.New("blocked: not a public web address")

// scanner answers /api/scan.
type scanner struct {
	follow     *http.Client // follows up to 5 redirects
	noRedirect *http.Client // stops at the first reply
	slots      chan struct{}
	limit      *rateLimiter

	// The ports to use. Always 443 and 80, except in tests.
	httpsPort, httpPort string
}

// newScanner returns the real scanner: public addresses only.
func newScanner() *scanner {
	return newScannerWith(publicWebAddress, nil)
}

// newScannerWith lets tests allow local test servers (allowed) and trust
// their made-up certificates (roots). nil roots means the normal ones.
func newScannerWith(allowed func(netip.AddrPort) bool, roots *x509.CertPool) *scanner {
	dialer := &net.Dialer{
		Timeout: 5 * time.Second,
		// Control runs after the name is looked up, just before connecting,
		// with the real IP address and port.
		Control: func(network, address string, _ syscall.RawConn) error {
			ap, err := netip.ParseAddrPort(address)
			if err != nil {
				return err
			}
			if !allowed(ap) {
				return fmt.Errorf("%w (%s)", errBlocked, ap.Addr())
			}
			return nil
		},
	}
	transport := &http.Transport{
		Proxy:                  nil, // never send through a proxy
		DialContext:            dialer.DialContext,
		TLSClientConfig:        &tls.Config{RootCAs: roots},
		TLSHandshakeTimeout:    5 * time.Second,
		ResponseHeaderTimeout:  8 * time.Second,
		MaxResponseHeaderBytes: 64 << 10,
		DisableCompression:     true, // so we can see if the site compresses
		DisableKeepAlives:      true,
	}
	return &scanner{
		follow: &http.Client{
			Transport: transport,
			Timeout:   10 * time.Second,
			CheckRedirect: func(req *http.Request, via []*http.Request) error {
				if len(via) >= 5 {
					return errors.New("more than 5 redirects")
				}
				return nil
			},
		},
		noRedirect: &http.Client{
			Transport: transport,
			Timeout:   10 * time.Second,
			CheckRedirect: func(*http.Request, []*http.Request) error {
				return http.ErrUseLastResponse
			},
		},
		slots:     make(chan struct{}, maxConcurrentScans),
		limit:     newRateLimiter(scansPerVisitor, scanWindow),
		httpsPort: "443",
		httpPort:  "80",
	}
}

// blockedRanges are address ranges that look public to Go's IP checks but
// are not real public websites, or could lead somewhere private.
var blockedRanges = []netip.Prefix{
	netip.MustParsePrefix("0.0.0.0/8"),       // "this network"
	netip.MustParsePrefix("100.64.0.0/10"),   // carrier-grade NAT, some cloud metadata
	netip.MustParsePrefix("192.0.0.0/24"),    // protocol assignments
	netip.MustParsePrefix("192.0.2.0/24"),    // documentation
	netip.MustParsePrefix("198.18.0.0/15"),   // benchmarking
	netip.MustParsePrefix("198.51.100.0/24"), // documentation
	netip.MustParsePrefix("203.0.113.0/24"),  // documentation
	netip.MustParsePrefix("240.0.0.0/4"),     // reserved
	netip.MustParsePrefix("64:ff9b::/96"),    // IPv6 → IPv4 translation (could reach private IPv4)
	netip.MustParsePrefix("64:ff9b:1::/48"),  // local IPv6 → IPv4 translation
	netip.MustParsePrefix("2001:db8::/32"),   // documentation
	netip.MustParsePrefix("2002::/16"),       // 6to4 (could wrap a private IPv4)
}

// publicWebAddress reports whether the scanner may connect to ap: a public
// IP address on port 80 or 443.
func publicWebAddress(ap netip.AddrPort) bool {
	if p := ap.Port(); p != 80 && p != 443 {
		return false
	}
	ip := ap.Addr().Unmap() // treat ::ffff:10.0.0.1 as 10.0.0.1
	// IsGlobalUnicast is false for loopback (127.x, ::1), link-local
	// (169.254.x, including cloud metadata), multicast and 0.0.0.0.
	if !ip.IsGlobalUnicast() || ip.IsPrivate() {
		return false
	}
	for _, r := range blockedRanges {
		if r.Contains(ip) {
			return false
		}
	}
	return true
}

// parseTarget turns what the visitor typed ("example.com",
// "https://example.com/some/page") into a host name to check. Only the
// site itself is checked, never the path.
func parseTarget(raw string) (string, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return "", errors.New("enter a website address, like example.com")
	}
	if len(raw) > 300 {
		return "", errors.New("that address is too long")
	}
	if !strings.Contains(raw, "://") {
		raw = "https://" + raw
	}
	u, err := url.Parse(raw)
	if err != nil || u.Host == "" {
		return "", errors.New("that doesn't look like a website address")
	}
	if u.Scheme != "http" && u.Scheme != "https" {
		return "", errors.New("only http and https addresses can be checked")
	}
	if u.User != nil {
		return "", errors.New("addresses with a user name or password can't be checked")
	}
	if p := u.Port(); p != "" && p != "80" && p != "443" {
		return "", errors.New("only websites on the normal ports (80 and 443) can be checked")
	}
	host := strings.ToLower(strings.TrimSuffix(u.Hostname(), "."))
	if ip, err := netip.ParseAddr(host); err == nil {
		if !publicWebAddress(netip.AddrPortFrom(ip, 443)) {
			return "", errors.New("that is a private or reserved address")
		}
		return host, nil
	}
	// Single names like "localhost" or "server" are never public websites.
	if !strings.Contains(host, ".") {
		return "", errors.New("use a full website name, like example.com")
	}
	return host, nil
}

// checkResult is one row of the report. State is "pass", "fail" or "skip".
type checkResult struct {
	ID     string `json:"id"`
	Title  string `json:"title"`
	Why    string `json:"why"`
	Expect string `json:"expect"`
	Got    string `json:"got"`
	State  string `json:"state"`
}

type scanReport struct {
	Target string        `json:"target"`
	Checks []checkResult `json:"checks"`
	Ms     int64         `json:"ms"`
}

func (s *scanner) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	host, err := parseTarget(r.URL.Query().Get("url"))
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}

	visitor := clientIP(r)
	if !s.limit.allow(visitor) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{
			"error": "you've run a lot of checks; please try again in a few minutes",
		})
		return
	}
	select {
	case s.slots <- struct{}{}:
		defer func() { <-s.slots }()
	default:
		writeJSON(w, http.StatusTooManyRequests, map[string]string{
			"error": "the checker is busy; please try again in a moment",
		})
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), scanTimeout)
	defer cancel()
	report := s.scan(ctx, host)
	slog.Info("site checked", "target", host, "visitor", visitor, "ms", report.Ms)
	writeJSON(w, http.StatusOK, report)
}

// scan runs every check against host and returns the results in order.
func (s *scanner) scan(ctx context.Context, host string) scanReport {
	start := time.Now()
	report := scanReport{Target: host}
	add := func(c checkResult) { report.Checks = append(report.Checks, c) }

	// 1. The home page over HTTPS (following redirects). Most checks read
	//    this one reply.
	home, homeMs, homeErr := s.get(ctx, s.follow, siteURL("https", host, s.httpsPort))
	if homeErr != nil {
		add(failed(checkReachable, "no reply: "+describe(homeErr)))
	} else {
		got := fmt.Sprintf("%d in %d ms", home.status, homeMs)
		if home.finalHost != "" && home.finalHost != host {
			got += ", via " + home.finalHost
		}
		add(result(checkReachable, home.status < 400, got))
	}

	// 2. Plain http:// should send visitors to https://.
	add(s.checkRedirect(ctx, host))

	// 3. The rest read the HTTPS reply from step 1.
	if homeErr != nil {
		for _, c := range []checkInfo{checkCert, checkHSTS, checkNosniff, checkFraming, checkReferrer, checkCSP, checkServer, checkCompression} {
			add(skipped(c, "no HTTPS reply"))
		}
	} else {
		for _, c := range headerChecks(home) {
			add(c)
		}
	}

	report.Ms = time.Since(start).Milliseconds()
	return report
}

// siteURL is the home page address, like https://example.com/. The port
// is left out when it is the normal one, because some sites copy the Host
// header into their redirects (http://example.com:80 → https://example.com:80).
func siteURL(scheme, host, port string) string {
	u := url.URL{Scheme: scheme, Host: net.JoinHostPort(host, port), Path: "/"}
	if (scheme == "https" && port == "443") || (scheme == "http" && port == "80") {
		u.Host = host
		if strings.Contains(host, ":") { // IPv6 needs [brackets]
			u.Host = "[" + host + "]"
		}
	}
	return u.String()
}

// reply is the part of a response the checks need.
type reply struct {
	status    int
	header    http.Header
	tls       *tls.ConnectionState
	finalHost string
}

// get sends one GET request and reads at most maxScanRead of the body.
func (s *scanner) get(ctx context.Context, client *http.Client, target string) (reply, int64, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, target, nil)
	if err != nil {
		return reply{}, 0, err
	}
	req.Header.Set("User-Agent", userAgent)
	req.Header.Set("Accept", "text/html,*/*")
	req.Header.Set("Accept-Encoding", "gzip, br, zstd")

	start := time.Now()
	resp, err := client.Do(req)
	if err != nil {
		return reply{}, 0, err
	}
	defer resp.Body.Close()
	io.Copy(io.Discard, io.LimitReader(resp.Body, maxScanRead))
	return reply{
		status:    resp.StatusCode,
		header:    resp.Header,
		tls:       resp.TLS,
		finalHost: resp.Request.URL.Hostname(),
	}, time.Since(start).Milliseconds(), nil
}

func (s *scanner) checkRedirect(ctx context.Context, host string) checkResult {
	r, _, err := s.get(ctx, s.noRedirect, siteURL("http", host, s.httpPort))
	if err != nil {
		if errors.Is(err, syscall.ECONNREFUSED) {
			// Not offering plain HTTP at all is also safe.
			return result(checkHTTPSRedirect, true, "plain HTTP not offered")
		}
		return failed(checkHTTPSRedirect, "no reply: "+describe(err))
	}
	loc := r.header.Get("Location")
	isRedirect := r.status >= 300 && r.status < 400
	if isRedirect && strings.HasPrefix(strings.ToLower(loc), "https://") {
		return result(checkHTTPSRedirect, true, fmt.Sprintf("%d → %s", r.status, shorten(loc, 60)))
	}
	if isRedirect {
		return result(checkHTTPSRedirect, false, fmt.Sprintf("%d → %s (not https)", r.status, shorten(loc, 60)))
	}
	return result(checkHTTPSRedirect, false, fmt.Sprintf("%d, page served without HTTPS", r.status))
}

// headerChecks reads the HTTPS reply's certificate and headers.
func headerChecks(r reply) []checkResult {
	h := r.header
	var out []checkResult

	// Certificate: Go already refused the connection if it was invalid,
	// so here we only look at how long it has left.
	if r.tls == nil || len(r.tls.PeerCertificates) == 0 {
		out = append(out, failed(checkCert, "no certificate seen"))
	} else {
		cert := r.tls.PeerCertificates[0]
		days := int(time.Until(cert.NotAfter).Hours() / 24)
		out = append(out, result(checkCert, days >= 14,
			fmt.Sprintf("valid, %d days left, %s", days, tls.VersionName(r.tls.Version))))
	}

	hsts := h.Get("Strict-Transport-Security")
	out = append(out, result(checkHSTS, hstsMaxAge(hsts) > 0, orMissing(hsts)))

	nosniff := h.Get("X-Content-Type-Options")
	out = append(out, result(checkNosniff, strings.EqualFold(strings.TrimSpace(nosniff), "nosniff"), orMissing(nosniff)))

	xfo := strings.ToUpper(strings.TrimSpace(h.Get("X-Frame-Options")))
	csp := h.Get("Content-Security-Policy")
	switch {
	case strings.Contains(strings.ToLower(csp), "frame-ancestors"):
		out = append(out, result(checkFraming, true, "CSP frame-ancestors"))
	case xfo == "DENY" || xfo == "SAMEORIGIN":
		out = append(out, result(checkFraming, true, "X-Frame-Options: "+xfo))
	default:
		out = append(out, result(checkFraming, false, "missing"))
	}

	ref := h.Get("Referrer-Policy")
	out = append(out, result(checkReferrer, ref != "", orMissing(ref)))

	out = append(out, result(checkCSP, csp != "", orMissing(shorten(csp, 60))))

	server := h.Get("Server")
	switch {
	case server == "":
		out = append(out, result(checkServer, true, "hidden"))
	case strings.ContainsAny(server, "0123456789"):
		out = append(out, result(checkServer, false, server))
	default:
		out = append(out, result(checkServer, true, server+" (no version)"))
	}

	enc := h.Get("Content-Encoding")
	out = append(out, result(checkCompression, enc != "", orMissing(enc)))

	return out
}

// hstsMaxAge reads "max-age=N" from a Strict-Transport-Security header.
func hstsMaxAge(header string) int {
	for _, part := range strings.Split(header, ";") {
		name, value, ok := strings.Cut(strings.TrimSpace(part), "=")
		if ok && strings.EqualFold(name, "max-age") {
			n, err := strconv.Atoi(strings.Trim(value, `"`))
			if err == nil {
				return n
			}
		}
	}
	return 0
}

// checkInfo is the fixed text of one check.
type checkInfo struct{ id, title, why, expect string }

var (
	checkReachable = checkInfo{"reachable", "The site answers over HTTPS",
		"The home page loads over an encrypted connection.", "a reply below 400"}
	checkHTTPSRedirect = checkInfo{"https-redirect", "Plain HTTP goes to HTTPS",
		"Someone typing http:// is moved to the encrypted site.", "a redirect to https://"}
	checkCert = checkInfo{"certificate", "The certificate is valid",
		"The browser can prove it is talking to the real site.", "valid, 14+ days left"}
	checkHSTS = checkInfo{"hsts", "Browsers are told to always use HTTPS",
		"Strict-Transport-Security stops later visits from using plain HTTP.", "Strict-Transport-Security"}
	checkNosniff = checkInfo{"nosniff", "Browsers don't guess file types",
		"Stops an uploaded file from being run as a script.", "X-Content-Type-Options: nosniff"}
	checkFraming = checkInfo{"framing", "Other sites can't frame this one",
		"Stops click-jacking, where a site hides this one under fake buttons.", "X-Frame-Options or CSP frame-ancestors"}
	checkReferrer = checkInfo{"referrer", "Links don't leak full addresses",
		"Referrer-Policy limits what other sites learn when someone follows a link.", "Referrer-Policy"}
	checkCSP = checkInfo{"csp", "A content security policy is set",
		"Content-Security-Policy limits where scripts can load from. Strong, but takes care to set up.", "Content-Security-Policy"}
	checkServer = checkInfo{"server-header", "Server software version is hidden",
		"Showing exact versions helps attackers pick known bugs.", "no version number"}
	checkCompression = checkInfo{"compression", "Pages are compressed",
		"Smaller downloads, faster pages.", "gzip, br or zstd"}
)

func result(c checkInfo, pass bool, got string) checkResult {
	state := "fail"
	if pass {
		state = "pass"
	}
	return checkResult{ID: c.id, Title: c.title, Why: c.why, Expect: c.expect, Got: got, State: state}
}

func failed(c checkInfo, got string) checkResult { return result(c, false, got) }

func skipped(c checkInfo, got string) checkResult {
	r := result(c, false, got)
	r.State = "skip"
	return r
}

// describe turns a connection error into a short, plain message.
func describe(err error) string {
	var dnsErr *net.DNSError
	var certErr *tls.CertificateVerificationError
	switch {
	case errors.Is(err, errBlocked):
		return "the address is private or reserved, so it was not contacted"
	case errors.As(err, &dnsErr):
		return "no such website name"
	case errors.As(err, &certErr):
		return "certificate is not valid"
	case errors.Is(err, context.DeadlineExceeded) || strings.Contains(err.Error(), "timeout"):
		return "timed out"
	case errors.Is(err, syscall.ECONNREFUSED):
		return "connection refused"
	default:
		return shorten(err.Error(), 80)
	}
}

func orMissing(s string) string {
	if strings.TrimSpace(s) == "" {
		return "missing"
	}
	return s
}

func shorten(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return s[:n] + "…"
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}

// clientIP is the visitor's address. Caddy, the only way in, puts it in
// X-Forwarded-For (as the last entry, after anything the visitor sent).
func clientIP(r *http.Request) string {
	if fwd := r.Header.Get("X-Forwarded-For"); fwd != "" {
		parts := strings.Split(fwd, ",")
		return strings.TrimSpace(parts[len(parts)-1])
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

// rateLimiter allows each key (a visitor's IP) max uses per window.
type rateLimiter struct {
	mu     sync.Mutex
	max    int
	window time.Duration
	seen   map[string][]time.Time
	now    func() time.Time
}

func newRateLimiter(max int, window time.Duration) *rateLimiter {
	return &rateLimiter{max: max, window: window, seen: map[string][]time.Time{}, now: time.Now}
}

func (l *rateLimiter) allow(key string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()

	// Forget uses older than the window, for everyone, so the map can't
	// grow without end.
	for k, times := range l.seen {
		kept := times[:0]
		for _, t := range times {
			if now.Sub(t) < l.window {
				kept = append(kept, t)
			}
		}
		if len(kept) == 0 {
			delete(l.seen, k)
		} else {
			l.seen[k] = kept
		}
	}

	if len(l.seen[key]) >= l.max {
		return false
	}
	l.seen[key] = append(l.seen[key], now)
	return true
}
