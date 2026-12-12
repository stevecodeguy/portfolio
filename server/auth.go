package main

// "Sign in with GitHub" demo: OAuth 2.0 sign-in and a JWT session.
//
// OAuth 2.0 lets a visitor prove who they are on GitHub without ever giving
// this site their GitHub password. The steps:
//
//  1. GET /auth/github/login
//     Makes two random secrets: "state" and a PKCE "verifier". Keeps both
//     in a short-lived cookie, and sends the visitor to GitHub with the
//     state and a hash of the verifier (the "challenge").
//  2. The visitor says yes on github.com. GitHub sends them back to
//     GET /auth/github/callback?code=...&state=...
//  3. The callback checks the state matches the cookie. This stops another
//     site from tricking a visitor into finishing a sign-in it started
//     (CSRF, cross-site request forgery).
//  4. The server swaps the one-time code for a GitHub access token, sending
//     the app's client secret and the verifier. PKCE (Proof Key for Code
//     Exchange) means a stolen code is useless without the verifier.
//  5. It asks GitHub "who is this?" (public profile only, no scopes), then
//     forgets the GitHub token. Nothing is saved anywhere.
//  6. It gives the visitor a JWT (JSON Web Token) in a cookie: a small
//     signed note saying "this is @login until <time>". Any change to the
//     note breaks its signature, so nobody can edit their way in.
//
// GET /api/me reads the JWT (from the cookie, or an "Authorization: Bearer"
// header like an API client would send) and says who is signed in.
// POST /auth/logout deletes the cookie.
//
// The JWT signing key is made fresh, at random, each time the server
// starts. So a restart (every deploy) signs everyone out. That's fine for a
// demo, and it means there is no signing key to keep secret on disk.

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const (
	sessionCookie  = "session"
	stateCookie    = "oauth_state"
	sessionLength  = time.Hour
	loginTimeLimit = 10 * time.Minute // from leaving for GitHub to coming back
	maxTokenLength = 4096
)

// githubAuth holds the OAuth settings. The client ID and secret come from
// the "OAuth App" made on GitHub (Settings → Developer settings).
type githubAuth struct {
	clientID     string
	clientSecret string
	publicURL    string // https://stevecodeguy.com, for the callback address
	signingKey   []byte // signs the JWTs
	issuer       string // "iss" in every JWT: who made it

	// GitHub's addresses. Tests point these at a pretend GitHub.
	authorizeURL string
	tokenURL     string
	userURL      string
	client       *http.Client

	now func() time.Time
}

func newGithubAuth(clientID, clientSecret, publicURL string) *githubAuth {
	key := make([]byte, 32)
	if _, err := rand.Read(key); err != nil {
		panic(err) // the system's random source is broken; nothing is safe
	}
	return &githubAuth{
		clientID:     clientID,
		clientSecret: clientSecret,
		publicURL:    strings.TrimSuffix(publicURL, "/"),
		signingKey:   key,
		issuer:       publicURL,
		authorizeURL: "https://github.com/login/oauth/authorize",
		tokenURL:     "https://github.com/login/oauth/access_token",
		userURL:      "https://api.github.com/user",
		client:       &http.Client{Timeout: 10 * time.Second},
		now:          time.Now,
	}
}

// configured is false until GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET are
// in server.env. Until then, sign-in politely says it's switched off.
func (a *githubAuth) configured() bool {
	return a.clientID != "" && a.clientSecret != ""
}

func (a *githubAuth) callbackURL() string {
	return a.publicURL + "/auth/github/callback"
}

// randomString returns n random bytes as URL-safe text.
func randomString(n int) string {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return base64.RawURLEncoding.EncodeToString(b)
}

// pkceChallenge is the hash of the verifier that goes to GitHub first.
// GitHub later checks that sha256(verifier) matches it.
func pkceChallenge(verifier string) string {
	sum := sha256.Sum256([]byte(verifier))
	return base64.RawURLEncoding.EncodeToString(sum[:])
}

// ---- Step 1: send the visitor to GitHub ----

func (a *githubAuth) handleLogin(w http.ResponseWriter, r *http.Request) {
	if !a.configured() {
		http.Redirect(w, r, "/sign-in?error=not-set-up", http.StatusFound)
		return
	}
	state := randomString(32)
	verifier := randomString(32)

	http.SetCookie(w, &http.Cookie{
		Name:     stateCookie,
		Value:    state + "." + verifier,
		Path:     "/auth/github", // only sent back to the callback
		MaxAge:   int(loginTimeLimit.Seconds()),
		HttpOnly: true, // page scripts can't read it
		Secure:   true, // only sent over HTTPS
		// Lax: sent when GitHub sends the visitor back (a normal link),
		// but not with requests other sites make in the background.
		SameSite: http.SameSiteLaxMode,
	})

	q := url.Values{
		"client_id":             {a.clientID},
		"redirect_uri":          {a.callbackURL()},
		"state":                 {state},
		"code_challenge":        {pkceChallenge(verifier)},
		"code_challenge_method": {"S256"},
		"allow_signup":          {"false"},
		// No "scope": the token can only read public profile information.
	}
	w.Header().Set("Cache-Control", "no-store")
	http.Redirect(w, r, a.authorizeURL+"?"+q.Encode(), http.StatusFound)
}

// ---- Steps 2 to 6: GitHub sends the visitor back ----

func (a *githubAuth) handleCallback(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	fail := func(reason string, err error) {
		slog.Info("sign-in failed", "reason", reason, "err", err)
		http.Redirect(w, r, "/sign-in?error="+reason, http.StatusFound)
	}
	if !a.configured() {
		fail("not-set-up", nil)
		return
	}

	// The state cookie is used once, whatever happens next.
	cookie, err := r.Cookie(stateCookie)
	http.SetCookie(w, &http.Cookie{Name: stateCookie, Path: "/auth/github", MaxAge: -1,
		HttpOnly: true, Secure: true, SameSite: http.SameSiteLaxMode})

	q := r.URL.Query()
	if q.Get("error") == "access_denied" {
		fail("cancelled", nil)
		return
	}
	if err != nil {
		fail("expired", err) // no cookie: too slow, or started somewhere else
		return
	}
	state, verifier, ok := strings.Cut(cookie.Value, ".")
	if !ok || subtle.ConstantTimeCompare([]byte(state), []byte(q.Get("state"))) != 1 {
		fail("bad-state", nil)
		return
	}
	code := q.Get("code")
	if code == "" || len(code) > 200 {
		fail("no-code", nil)
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	token, err := a.exchangeCode(ctx, code, verifier)
	if err != nil {
		fail("github-refused", err)
		return
	}
	user, err := a.fetchUser(ctx, token)
	if err != nil {
		fail("github-refused", err)
		return
	}
	// The GitHub token is dropped here: it is never saved or sent on.

	now := a.now()
	jwt := a.signJWT(sessionClaims{
		Issuer:   a.issuer,
		Subject:  fmt.Sprintf("github:%d", user.ID),
		Login:    user.Login,
		Name:     user.Name,
		Avatar:   user.AvatarURL,
		IssuedAt: now.Unix(),
		Expires:  now.Add(sessionLength).Unix(),
	})
	http.SetCookie(w, &http.Cookie{
		Name:     sessionCookie,
		Value:    jwt,
		Path:     "/",
		MaxAge:   int(sessionLength.Seconds()),
		HttpOnly: true,
		Secure:   true,
		SameSite: http.SameSiteLaxMode,
	})
	slog.Info("someone signed in") // not who: the sign-in page promises no log of it
	http.Redirect(w, r, "/sign-in", http.StatusFound)
}

// exchangeCode swaps the one-time code for a GitHub access token.
func (a *githubAuth) exchangeCode(ctx context.Context, code, verifier string) (string, error) {
	form := url.Values{
		"client_id":     {a.clientID},
		"client_secret": {a.clientSecret},
		"code":          {code},
		"redirect_uri":  {a.callbackURL()},
		"code_verifier": {verifier},
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, a.tokenURL, strings.NewReader(form.Encode()))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Accept", "application/json")

	var out struct {
		AccessToken string `json:"access_token"`
		Error       string `json:"error"`
	}
	if err := a.doJSON(req, &out); err != nil {
		return "", err
	}
	// GitHub answers 200 even when it refuses, with "error" filled in.
	if out.Error != "" || out.AccessToken == "" {
		return "", fmt.Errorf("token exchange refused: %q", out.Error)
	}
	return out.AccessToken, nil
}

type githubUser struct {
	ID        int64  `json:"id"`
	Login     string `json:"login"`
	Name      string `json:"name"`
	AvatarURL string `json:"avatar_url"`
}

// fetchUser asks GitHub who the token belongs to.
func (a *githubAuth) fetchUser(ctx context.Context, token string) (githubUser, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, a.userURL, nil)
	if err != nil {
		return githubUser{}, err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Accept", "application/vnd.github+json")
	var u githubUser
	if err := a.doJSON(req, &u); err != nil {
		return githubUser{}, err
	}
	if u.ID == 0 || u.Login == "" {
		return githubUser{}, errors.New("GitHub sent no user")
	}
	return u, nil
}

func (a *githubAuth) doJSON(req *http.Request, out any) error {
	req.Header.Set("User-Agent", "stevecodeguy-site")
	resp, err := a.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("%s answered %d", req.URL.Host, resp.StatusCode)
	}
	return json.NewDecoder(io.LimitReader(resp.Body, 64<<10)).Decode(out)
}

// ---- The session: who is signed in ----

func (a *githubAuth) handleMe(w http.ResponseWriter, r *http.Request) {
	token := ""
	if h := r.Header.Get("Authorization"); h != "" {
		// The standard form is "Authorization: Bearer <token>".
		var ok bool
		if token, ok = strings.CutPrefix(h, "Bearer "); !ok {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "use: Authorization: Bearer <token>"})
			return
		}
	} else if c, err := r.Cookie(sessionCookie); err == nil {
		token = c.Value
	}
	if token == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "not signed in"})
		return
	}
	claims, err := a.verifyJWT(token)
	if err != nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, claims)
}

func (a *githubAuth) handleLogout(w http.ResponseWriter, r *http.Request) {
	http.SetCookie(w, &http.Cookie{Name: sessionCookie, Path: "/", MaxAge: -1,
		HttpOnly: true, Secure: true, SameSite: http.SameSiteLaxMode})
	w.WriteHeader(http.StatusNoContent)
}

// handleStatus tells the sign-in page whether sign-in is switched on.
func (a *githubAuth) handleStatus(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]bool{"enabled": a.configured()})
}

// ---- JWT (JSON Web Token) ----
//
// A JWT is three parts joined by dots: header.claims.signature
//   header    {"alg":"HS256","typ":"JWT"}, base64url-encoded
//   claims    the note itself, base64url-encoded (readable by anyone!)
//   signature HMAC-SHA256 of "header.claims" with the server's key
//
// The claims aren't secret, only tamper-proof. So they hold nothing
// private: a public GitHub name and picture, and the times.

type sessionClaims struct {
	Issuer   string `json:"iss"`
	Subject  string `json:"sub"`
	Login    string `json:"login"`
	Name     string `json:"name,omitempty"`
	Avatar   string `json:"avatar,omitempty"`
	IssuedAt int64  `json:"iat"`
	Expires  int64  `json:"exp"`
}

var jwtHeader = base64.RawURLEncoding.EncodeToString([]byte(`{"alg":"HS256","typ":"JWT"}`))

func (a *githubAuth) signJWT(c sessionClaims) string {
	body, _ := json.Marshal(c)
	unsigned := jwtHeader + "." + base64.RawURLEncoding.EncodeToString(body)
	return unsigned + "." + a.signature(unsigned)
}

func (a *githubAuth) signature(unsigned string) string {
	mac := hmac.New(sha256.New, a.signingKey)
	mac.Write([]byte(unsigned))
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

// verifyJWT checks a token and returns its claims. Every check must pass.
func (a *githubAuth) verifyJWT(token string) (sessionClaims, error) {
	var c sessionClaims
	if len(token) > maxTokenLength {
		return c, errors.New("token too long")
	}
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return c, errors.New("not a JWT")
	}

	// Only accept the one kind of token this server makes. A famous JWT
	// mistake is to trust the header's "alg": an attacker sets it to
	// "none" and leaves the signature off.
	header, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return c, errors.New("bad header")
	}
	var h struct {
		Alg string `json:"alg"`
		Typ string `json:"typ"`
	}
	if json.Unmarshal(header, &h) != nil || h.Alg != "HS256" {
		return c, errors.New("wrong signing method")
	}

	// hmac.Equal takes the same time whether the first or last byte
	// differs, so timing can't reveal how close a guess was.
	want := a.signature(parts[0] + "." + parts[1])
	if !hmac.Equal([]byte(want), []byte(parts[2])) {
		return c, errors.New("bad signature")
	}

	body, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil || json.Unmarshal(body, &c) != nil {
		return sessionClaims{}, errors.New("bad claims")
	}
	if c.Issuer != a.issuer {
		return sessionClaims{}, errors.New("wrong issuer")
	}
	if a.now().Unix() >= c.Expires {
		return sessionClaims{}, errors.New("token expired")
	}
	return c, nil
}
