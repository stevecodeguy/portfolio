package main

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"
)

// fakeGitHub pretends to be GitHub's sign-in and user addresses. Like the
// real one, it only hands out a token when the client secret is right and
// the PKCE verifier matches the challenge from the first step.
type fakeGitHub struct {
	*httptest.Server
	mu         sync.Mutex
	challenges map[string]string // code → challenge it was issued for
	tokenCalls int
}

const (
	testClientID     = "test-client-id"
	testClientSecret = "test-client-secret"
	testPublicURL    = "https://site.example"
)

func newFakeGitHub(t *testing.T) *fakeGitHub {
	t.Helper()
	g := &fakeGitHub{challenges: map[string]string{}}
	mux := http.NewServeMux()

	// The visitor's "yes" on github.com, reduced to: remember the
	// challenge, and hand out a code for it.
	mux.HandleFunc("GET /login/oauth/authorize", func(w http.ResponseWriter, r *http.Request) {
		code := "code-" + randomString(6)
		g.mu.Lock()
		g.challenges[code] = r.URL.Query().Get("code_challenge")
		g.mu.Unlock()
		back := r.URL.Query().Get("redirect_uri") + "?code=" + code + "&state=" + url.QueryEscape(r.URL.Query().Get("state"))
		http.Redirect(w, r, back, http.StatusFound)
	})

	mux.HandleFunc("POST /login/oauth/access_token", func(w http.ResponseWriter, r *http.Request) {
		r.ParseForm()
		g.mu.Lock()
		g.tokenCalls++
		challenge, known := g.challenges[r.Form.Get("code")]
		delete(g.challenges, r.Form.Get("code")) // codes work once
		g.mu.Unlock()
		switch {
		case r.Form.Get("client_secret") != testClientSecret:
			json.NewEncoder(w).Encode(map[string]string{"error": "incorrect_client_credentials"})
		case !known:
			json.NewEncoder(w).Encode(map[string]string{"error": "bad_verification_code"})
		case pkceChallenge(r.Form.Get("code_verifier")) != challenge:
			json.NewEncoder(w).Encode(map[string]string{"error": "invalid_grant"})
		case r.Form.Get("redirect_uri") != testPublicURL+"/auth/github/callback":
			json.NewEncoder(w).Encode(map[string]string{"error": "redirect_uri_mismatch"})
		default:
			json.NewEncoder(w).Encode(map[string]string{"access_token": "gho_good", "token_type": "bearer"})
		}
	})

	mux.HandleFunc("GET /user", func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer gho_good" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		json.NewEncoder(w).Encode(githubUser{ID: 42, Login: "octocat", Name: "The Octocat",
			AvatarURL: "https://avatars.githubusercontent.com/u/42"})
	})

	g.Server = httptest.NewServer(mux)
	t.Cleanup(g.Close)
	return g
}

// newTestAuth returns sign-in settings that use the pretend GitHub.
func newTestAuth(g *fakeGitHub) *githubAuth {
	a := newGithubAuth(testClientID, testClientSecret, testPublicURL)
	a.authorizeURL = g.URL + "/login/oauth/authorize"
	a.tokenURL = g.URL + "/login/oauth/access_token"
	a.userURL = g.URL + "/user"
	return a
}

// browser is a tiny stand-in for a web browser: it keeps cookies and
// stops at every redirect so the test can look at it.
type browser struct {
	t       *testing.T
	site    *httptest.Server
	cookies map[string]*http.Cookie
}

func newBrowser(t *testing.T, a *githubAuth) *browser {
	site := httptest.NewServer(newMux(&mailHook{key: []byte(testKey)}, newScanner(), a, newEquipmentDemo()))
	t.Cleanup(site.Close)
	return &browser{t: t, site: site, cookies: map[string]*http.Cookie{}}
}

var noFollow = &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error {
	return http.ErrUseLastResponse
}}

// do sends a request to the site (a path) or elsewhere (a full URL). The
// site's own address in a redirect is swapped for the test server's.
func (b *browser) do(method, target string) *http.Response {
	b.t.Helper()
	target = strings.Replace(target, testPublicURL, b.site.URL, 1)
	if strings.HasPrefix(target, "/") {
		target = b.site.URL + target
	}
	req := httptest.NewRequest(method, target, nil)
	req.RequestURI = ""
	if strings.HasPrefix(target, b.site.URL) {
		for _, c := range b.cookies {
			req.AddCookie(&http.Cookie{Name: c.Name, Value: c.Value})
		}
	}
	resp, err := noFollow.Do(req)
	if err != nil {
		b.t.Fatal(err)
	}
	resp.Body.Close()
	for _, c := range resp.Cookies() {
		if c.MaxAge < 0 {
			delete(b.cookies, c.Name)
		} else {
			b.cookies[c.Name] = c
		}
	}
	return resp
}

func (b *browser) me() (int, sessionClaims) {
	b.t.Helper()
	req, _ := http.NewRequest("GET", b.site.URL+"/api/me", nil)
	if c, ok := b.cookies[sessionCookie]; ok {
		req.AddCookie(&http.Cookie{Name: c.Name, Value: c.Value})
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		b.t.Fatal(err)
	}
	defer resp.Body.Close()
	var c sessionClaims
	json.NewDecoder(resp.Body).Decode(&c)
	return resp.StatusCode, c
}

func TestSignInWithGitHub(t *testing.T) {
	g := newFakeGitHub(t)
	b := newBrowser(t, newTestAuth(g))

	// 1. Start: off to GitHub, with state and PKCE challenge.
	resp := b.do("GET", "/auth/github/login")
	if resp.StatusCode != http.StatusFound {
		t.Fatalf("login: got %d, want 302", resp.StatusCode)
	}
	toGitHub, _ := url.Parse(resp.Header.Get("Location"))
	q := toGitHub.Query()
	if q.Get("client_id") != testClientID || q.Get("code_challenge_method") != "S256" ||
		q.Get("state") == "" || q.Get("code_challenge") == "" || q.Get("scope") != "" {
		t.Fatalf("login redirect is missing something: %s", toGitHub)
	}
	stateC := b.cookies[stateCookie]
	if stateC == nil || !stateC.HttpOnly || !stateC.Secure || stateC.SameSite != http.SameSiteLaxMode {
		t.Fatalf("state cookie must be HttpOnly, Secure and SameSite=Lax: %+v", stateC)
	}
	if strings.Contains(stateC.Value, q.Get("code_challenge")) {
		t.Fatal("the challenge must be a hash, not the verifier itself")
	}

	// 2. "GitHub" sends the browser back with a code.
	back := b.do("GET", toGitHub.String()).Header.Get("Location")

	// 3-6. The callback checks everything and hands out a JWT.
	resp = b.do("GET", back)
	if resp.StatusCode != http.StatusFound || resp.Header.Get("Location") != "/sign-in" {
		t.Fatalf("callback: got %d to %q, want 302 to /sign-in", resp.StatusCode, resp.Header.Get("Location"))
	}
	if _, still := b.cookies[stateCookie]; still {
		t.Fatal("state cookie should be deleted after use")
	}
	sess := b.cookies[sessionCookie]
	if sess == nil || !sess.HttpOnly || !sess.Secure {
		t.Fatalf("session cookie must be HttpOnly and Secure: %+v", sess)
	}

	status, who := b.me()
	if status != http.StatusOK || who.Login != "octocat" || who.Subject != "github:42" {
		t.Fatalf("/api/me = %d %+v, want octocat", status, who)
	}
	if who.Expires-who.IssuedAt != int64(sessionLength.Seconds()) {
		t.Fatalf("session should last %v", sessionLength)
	}

	// Sign out.
	if resp := b.do("POST", "/auth/logout"); resp.StatusCode != http.StatusNoContent {
		t.Fatalf("logout: got %d", resp.StatusCode)
	}
	if status, _ := b.me(); status != http.StatusUnauthorized {
		t.Fatalf("after logout /api/me = %d, want 401", status)
	}
}

func TestCallbackWithWrongStateIsRefused(t *testing.T) {
	g := newFakeGitHub(t)
	b := newBrowser(t, newTestAuth(g))

	b.do("GET", "/auth/github/login")
	// Someone else's link, with a state this browser never made (CSRF).
	resp := b.do("GET", "/auth/github/callback?code=stolen&state=not-mine")
	if got := resp.Header.Get("Location"); got != "/sign-in?error=bad-state" {
		t.Fatalf("got redirect to %q, want bad-state", got)
	}
	if g.tokenCalls != 0 {
		t.Fatal("GitHub was asked for a token despite the wrong state")
	}
	if status, _ := b.me(); status != http.StatusUnauthorized {
		t.Fatal("wrong state still signed the visitor in")
	}
}

func TestCallbackWithoutStartingIsRefused(t *testing.T) {
	b := newBrowser(t, newTestAuth(newFakeGitHub(t)))
	resp := b.do("GET", "/auth/github/callback?code=x&state=y")
	if got := resp.Header.Get("Location"); got != "/sign-in?error=expired" {
		t.Fatalf("got redirect to %q, want expired", got)
	}
}

func TestCancelledOnGitHub(t *testing.T) {
	b := newBrowser(t, newTestAuth(newFakeGitHub(t)))
	b.do("GET", "/auth/github/login")
	resp := b.do("GET", "/auth/github/callback?error=access_denied&state=whatever")
	if got := resp.Header.Get("Location"); got != "/sign-in?error=cancelled" {
		t.Fatalf("got redirect to %q, want cancelled", got)
	}
}

func TestStolenCodeIsUselessWithoutTheVerifier(t *testing.T) {
	g := newFakeGitHub(t)
	a := newTestAuth(g)

	// The victim starts signing in; an attacker grabs the code on its way
	// back, then tries to swap it for a token with their own verifier.
	victim := newBrowser(t, a)
	toGitHub := victim.do("GET", "/auth/github/login").Header.Get("Location")
	back, _ := url.Parse(victim.do("GET", toGitHub).Header.Get("Location"))

	_, err := a.exchangeCode(t.Context(), back.Query().Get("code"), "attackers-own-verifier")
	if err == nil {
		t.Fatal("a code was exchanged with the wrong PKCE verifier")
	}
}

func TestSignInSwitchedOffWithoutSettings(t *testing.T) {
	b := newBrowser(t, newGithubAuth("", "", testPublicURL))
	resp := b.do("GET", "/auth/github/login")
	if got := resp.Header.Get("Location"); got != "/sign-in?error=not-set-up" {
		t.Fatalf("got redirect to %q, want not-set-up", got)
	}
	resp = b.do("GET", "/api/auth/status")
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("status: got %d", resp.StatusCode)
	}
}

func TestJWTChecks(t *testing.T) {
	now := time.Date(2026, 6, 1, 12, 0, 0, 0, time.UTC)
	a := newGithubAuth(testClientID, testClientSecret, testPublicURL)
	a.now = func() time.Time { return now }
	good := sessionClaims{Issuer: testPublicURL, Subject: "github:42", Login: "octocat",
		IssuedAt: now.Unix(), Expires: now.Add(time.Hour).Unix()}
	token := a.signJWT(good)

	if c, err := a.verifyJWT(token); err != nil || c.Login != "octocat" {
		t.Fatalf("good token refused: %v", err)
	}

	parts := strings.Split(token, ".")
	enc := func(v any) string {
		b, _ := json.Marshal(v)
		return base64.RawURLEncoding.EncodeToString(b)
	}
	admin := good
	admin.Login = "admin"

	other := newGithubAuth(testClientID, testClientSecret, testPublicURL)
	expired := good
	expired.Expires = now.Unix()
	wrongIssuer := good
	wrongIssuer.Issuer = "https://evil.example"

	bad := map[string]string{
		"claims edited, old signature": parts[0] + "." + enc(admin) + "." + parts[2],
		`"alg":"none", no signature`:   enc(map[string]string{"alg": "none", "typ": "JWT"}) + "." + enc(admin) + ".",
		"signed by another server":     other.signJWT(good),
		"expired":                      a.signJWT(expired),
		"made for another site":        a.signJWT(wrongIssuer),
		"random signature":             parts[0] + "." + parts[1] + "." + randomString(32),
		"two parts":                    parts[0] + "." + parts[1],
		"not a token":                  "hello",
		"far too long":                 strings.Repeat("a", maxTokenLength+1),
	}
	for name, tok := range bad {
		if _, err := a.verifyJWT(tok); err == nil {
			t.Errorf("%s: token accepted, want refused", name)
		}
	}
}

func TestMeAcceptsABearerToken(t *testing.T) {
	a := newGithubAuth(testClientID, testClientSecret, testPublicURL)
	now := time.Now()
	token := a.signJWT(sessionClaims{Issuer: testPublicURL, Subject: "github:42", Login: "octocat",
		IssuedAt: now.Unix(), Expires: now.Add(time.Hour).Unix()})

	for header, want := range map[string]int{
		"Bearer " + token: http.StatusOK,
		"Bearer nope":     http.StatusUnauthorized,
		token:             http.StatusUnauthorized, // missing "Bearer "
	} {
		rec := httptest.NewRecorder()
		req := httptest.NewRequest("GET", "/api/me", nil)
		req.Header.Set("Authorization", header)
		a.handleMe(rec, req)
		if rec.Code != want {
			t.Errorf("Authorization %.20q…: got %d, want %d", header, rec.Code, want)
		}
	}
}
