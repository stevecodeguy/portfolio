package main

import (
	"compress/gzip"
	"context"
	"crypto/x509"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"net/url"
	"strings"
	"testing"
	"time"
)

func TestOnlyPublicWebAddressesAreAllowed(t *testing.T) {
	cases := []struct {
		addr string
		want bool
	}{
		{"8.8.8.8:443", true},
		{"8.8.8.8:80", true},
		{"[2606:4700:4700::1111]:443", true},
		{"8.8.8.8:22", false},            // not a web port
		{"127.0.0.1:443", false},         // this machine
		{"10.0.0.1:443", false},          // private network
		{"172.16.0.1:443", false},        // private network (Docker uses these)
		{"192.168.1.1:443", false},       // home network
		{"169.254.169.254:80", false},    // cloud metadata service
		{"100.100.100.200:80", false},    // carrier-grade NAT / other clouds' metadata
		{"0.0.0.0:80", false},            // "this network"
		{"[::1]:443", false},             // this machine, IPv6
		{"[fc00::1]:443", false},         // private IPv6
		{"[fe80::1]:443", false},         // link-local IPv6
		{"[::ffff:10.0.0.1]:443", false}, // private IPv4 written as IPv6
		{"[64:ff9b::a00:1]:443", false},  // IPv6 → private IPv4 translation
		{"[2002:a00:1::1]:443", false},   // 6to4 wrapping 10.0.0.1
		{"203.0.113.5:443", false},       // documentation range
	}
	for _, c := range cases {
		if got := publicWebAddress(netip.MustParseAddrPort(c.addr)); got != c.want {
			t.Errorf("publicWebAddress(%s) = %v, want %v", c.addr, got, c.want)
		}
	}
}

func TestParseTarget(t *testing.T) {
	good := map[string]string{
		"stevecodeguy.com":                  "stevecodeguy.com",
		"  StevecodeGuy.com.  ":             "stevecodeguy.com",
		"https://example.com/some/page?q=1": "example.com",
		"http://example.com:80":             "example.com",
		"https://www.example.com:443/":      "www.example.com",
		"8.8.8.8":                           "8.8.8.8",
	}
	for in, want := range good {
		got, err := parseTarget(in)
		if err != nil || got != want {
			t.Errorf("parseTarget(%q) = %q, %v; want %q", in, got, err, want)
		}
	}

	bad := []string{
		"",
		"localhost",
		"server", // the Docker name of this very program
		"127.0.0.1",
		"169.254.169.254",
		"10.1.2.3",
		"[::1]",
		"ftp://example.com",
		"file:///etc/passwd",
		"https://user:pass@example.com",
		"https://example.com:8080",
		"https://example.com:22",
		strings.Repeat("a", 301) + ".com",
	}
	for _, in := range bad {
		if got, err := parseTarget(in); err == nil {
			t.Errorf("parseTarget(%q) = %q, want an error", in, got)
		}
	}
}

// localScanner returns a scanner that treats this machine's test servers
// as public, and trusts the test HTTPS server's certificate.
func localScanner(t *testing.T, tlsSrv *httptest.Server, plainPort string) *scanner {
	t.Helper()
	var roots *x509.CertPool
	if tlsSrv != nil {
		roots = tlsSrv.Client().Transport.(*http.Transport).TLSClientConfig.RootCAs
	}
	s := newScannerWith(func(ap netip.AddrPort) bool { return ap.Addr().IsLoopback() }, roots)
	if tlsSrv != nil {
		s.httpsPort = portOf(t, tlsSrv.URL)
	}
	if plainPort != "" {
		s.httpPort = plainPort
	}
	return s
}

func portOf(t *testing.T, raw string) string {
	t.Helper()
	u, err := url.Parse(raw)
	if err != nil {
		t.Fatal(err)
	}
	return u.Port()
}

// closedPort returns a local port that nothing listens on.
func closedPort(t *testing.T) string {
	t.Helper()
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	port := portOf(t, "http://"+l.Addr().String())
	l.Close()
	return port
}

func states(r scanReport) map[string]string {
	m := map[string]string{}
	for _, c := range r.Checks {
		m[c.ID] = c.State
	}
	return m
}

func TestWellConfiguredSitePassesEveryCheck(t *testing.T) {
	site := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Strict-Transport-Security", "max-age=31536000")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		h.Set("Content-Security-Policy", "default-src 'self'")
		h.Set("Content-Encoding", "gzip")
		gz := gzip.NewWriter(w)
		gz.Write([]byte("<html>hello</html>"))
		gz.Close()
	}))
	defer site.Close()
	redirect := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, site.URL+"/", http.StatusPermanentRedirect)
	}))
	defer redirect.Close()

	s := localScanner(t, site, portOf(t, redirect.URL))
	report := s.scan(context.Background(), "127.0.0.1")

	if len(report.Checks) != 10 {
		t.Fatalf("got %d checks, want 10", len(report.Checks))
	}
	for _, c := range report.Checks {
		if c.State != "pass" {
			t.Errorf("%s: %s (%s), want pass", c.ID, c.State, c.Got)
		}
	}
}

func TestBareSiteFailsTheSecurityChecks(t *testing.T) {
	site := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Server", "Apache/2.4.1")
		w.Write([]byte("<html>hello</html>"))
	}))
	defer site.Close()
	plain := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte("<html>no https here</html>"))
	}))
	defer plain.Close()

	s := localScanner(t, site, portOf(t, plain.URL))
	got := states(s.scan(context.Background(), "127.0.0.1"))

	want := map[string]string{
		"reachable":      "pass",
		"https-redirect": "fail",
		"certificate":    "pass",
		"hsts":           "fail",
		"nosniff":        "fail",
		"framing":        "fail",
		"referrer":       "fail",
		"csp":            "fail",
		"server-header":  "fail",
		"compression":    "fail",
	}
	for id, w := range want {
		if got[id] != w {
			t.Errorf("%s = %s, want %s", id, got[id], w)
		}
	}
}

func TestUnreachableSiteSkipsTheRest(t *testing.T) {
	s := localScanner(t, nil, closedPort(t))
	s.httpsPort = closedPort(t)
	report := s.scan(context.Background(), "127.0.0.1")
	got := states(report)

	if got["reachable"] != "fail" {
		t.Errorf("reachable = %s, want fail", got["reachable"])
	}
	// Nothing on port 80 at all is fine: no plain-HTTP page to fall into.
	if got["https-redirect"] != "pass" {
		t.Errorf("https-redirect = %s, want pass", got["https-redirect"])
	}
	for _, id := range []string{"certificate", "hsts", "csp", "compression"} {
		if got[id] != "skip" {
			t.Errorf("%s = %s, want skip", id, got[id])
		}
	}
}

func TestRealScannerNeverConnectsToPrivateAddresses(t *testing.T) {
	var hits int
	private := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits++
	}))
	defer private.Close()

	s := newScanner()
	_, _, err := s.get(context.Background(), s.follow, private.URL+"/")
	if !errors.Is(err, errBlocked) {
		t.Fatalf("err = %v, want errBlocked", err)
	}
	if hits != 0 {
		t.Fatalf("private server was contacted %d times", hits)
	}
}

func TestRedirectToPrivateAddressIsBlocked(t *testing.T) {
	// "inside" stands for a private service; "outside" for a public site
	// that tries to bounce the scanner to it.
	var insideHits int
	inside := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		insideHits++
	}))
	defer inside.Close()
	outside := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, inside.URL+"/secret", http.StatusFound)
	}))
	defer outside.Close()

	outsidePort := portOf(t, outside.URL)
	s := newScannerWith(func(ap netip.AddrPort) bool {
		return ap.Addr().IsLoopback() && ap.Port() == mustAtoiPort(t, outsidePort)
	}, nil)

	_, _, err := s.get(context.Background(), s.follow, outside.URL+"/")
	if !errors.Is(err, errBlocked) {
		t.Fatalf("err = %v, want errBlocked", err)
	}
	if insideHits != 0 {
		t.Fatalf("private server was contacted %d times", insideHits)
	}
}

func mustAtoiPort(t *testing.T, s string) uint16 {
	t.Helper()
	ap, err := netip.ParseAddrPort("127.0.0.1:" + s)
	if err != nil {
		t.Fatal(err)
	}
	return ap.Port()
}

func TestScanEndpointRefusesBadTargets(t *testing.T) {
	srv := httptest.NewServer(newMux(&mailHook{key: []byte(testKey)}, newScanner(), newGithubAuth("", "", "https://example.test"), newEquipmentDemo()))
	defer srv.Close()

	for _, target := range []string{"", "localhost", "169.254.169.254", "https://example.com:8080"} {
		resp, err := http.Get(srv.URL + "/api/scan?url=" + url.QueryEscape(target))
		if err != nil {
			t.Fatal(err)
		}
		var body map[string]string
		json.NewDecoder(resp.Body).Decode(&body)
		resp.Body.Close()
		if resp.StatusCode != http.StatusBadRequest || body["error"] == "" {
			t.Errorf("url=%q: got %d %v, want 400 with an error message", target, resp.StatusCode, body)
		}
	}
}

func TestBusyScannerAsksForRetry(t *testing.T) {
	s := newScanner()
	for i := 0; i < maxConcurrentScans; i++ {
		s.slots <- struct{}{}
	}
	rec := httptest.NewRecorder()
	s.ServeHTTP(rec, httptest.NewRequest("GET", "/api/scan?url=example.com", nil))
	if rec.Code != http.StatusTooManyRequests {
		t.Fatalf("got %d, want 429", rec.Code)
	}
}

func TestEachVisitorGetsTenScansPerTenMinutes(t *testing.T) {
	now := time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)
	l := newRateLimiter(10, 10*time.Minute)
	l.now = func() time.Time { return now }

	for i := 0; i < 10; i++ {
		if !l.allow("1.2.3.4") {
			t.Fatalf("scan %d refused, want allowed", i+1)
		}
	}
	if l.allow("1.2.3.4") {
		t.Fatal("11th scan allowed, want refused")
	}
	if !l.allow("5.6.7.8") {
		t.Fatal("a different visitor was refused")
	}

	now = now.Add(10 * time.Minute)
	if !l.allow("1.2.3.4") {
		t.Fatal("scan after the window refused, want allowed")
	}
	if len(l.seen) != 1 {
		t.Fatalf("old visitors not forgotten: %d kept", len(l.seen))
	}
}

func TestVisitorIPComesFromCaddy(t *testing.T) {
	r := httptest.NewRequest("GET", "/api/scan", nil)
	r.RemoteAddr = "172.18.0.3:5555" // Caddy's container
	r.Header.Set("X-Forwarded-For", "9.9.9.9, 1.2.3.4")
	if got := clientIP(r); got != "1.2.3.4" {
		t.Fatalf("clientIP = %q, want the last entry, added by Caddy", got)
	}
	r.Header.Del("X-Forwarded-For")
	if got := clientIP(r); got != "172.18.0.3" {
		t.Fatalf("clientIP = %q, want the connection's address", got)
	}
}

func TestHSTSMaxAge(t *testing.T) {
	cases := map[string]int{
		"max-age=31536000":                    31536000,
		"max-age=63072000; includeSubDomains": 63072000,
		`includeSubDomains; max-age="300"`:    300,
		"max-age=0":                           0,
		"":                                    0,
		"nonsense":                            0,
	}
	for in, want := range cases {
		if got := hstsMaxAge(in); got != want {
			t.Errorf("hstsMaxAge(%q) = %d, want %d", in, got, want)
		}
	}
}

func TestSiteURLLeavesOutNormalPorts(t *testing.T) {
	cases := []struct{ scheme, host, port, want string }{
		{"https", "example.com", "443", "https://example.com/"},
		{"http", "example.com", "80", "http://example.com/"},
		{"https", "127.0.0.1", "8443", "https://127.0.0.1:8443/"},
		{"https", "2606:4700::1111", "443", "https://[2606:4700::1111]/"},
	}
	for _, c := range cases {
		if got := siteURL(c.scheme, c.host, c.port); got != c.want {
			t.Errorf("siteURL(%s, %s, %s) = %s, want %s", c.scheme, c.host, c.port, got, c.want)
		}
	}
}
