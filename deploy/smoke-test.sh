#!/bin/sh
# Starts both images together, like on the server but on plain HTTP, and
# checks them through Caddy. GitHub Actions runs this on every build. It
# also works on a laptop:
#
#   deploy/smoke-test.sh <web-image> <server-image> <expected-version>
#
# It uses a made-up webhook key and GitHub app settings. The real ones are
# only on the server.
set -eu

WEB_IMAGE="$1"
SERVER_IMAGE="$2"
VERSION="$3"
KEY="smoke-test-key-not-a-real-secret"
BASE="http://localhost:18080"

cleanup() {
  docker rm -f smoke-web smoke-server >/dev/null 2>&1 || true
  docker network rm smoke-net >/dev/null 2>&1 || true
  docker volume rm smoke-mail >/dev/null 2>&1 || true
}
fail() {
  echo "FAILED: $*" >&2
  echo "---- Go server log ----" >&2
  docker logs smoke-server >&2 || true
  echo "---- Caddy log ----" >&2
  docker logs smoke-web >&2 || true
  exit 1
}
cleanup
trap cleanup EXIT

docker network create smoke-net >/dev/null
# A fresh named volume, just like the first deploy on the server. This
# proves the non-root Go program can write to it.
docker run -d --name smoke-server --network smoke-net --network-alias server \
  -e FORWARD_EMAIL_WEBHOOK_KEY="$KEY" \
  -e GITHUB_CLIENT_ID=smoke-client-id -e GITHUB_CLIENT_SECRET=smoke-not-a-real-secret \
  -v smoke-mail:/data "$SERVER_IMAGE" >/dev/null
docker run -d --name smoke-web --network smoke-net -p 18080:8080 \
  -e SITE_ADDRESS=:8080 -e WWW_ADDRESS=:8081 "$WEB_IMAGE" >/dev/null

# Wait (up to 15 seconds) until Caddy and the Go program both answer.
for i in $(seq 1 30); do
  curl -fsS "$BASE/api/health" >/dev/null 2>&1 && break
  sleep 0.5
done

# ---- The React site ----
curl -fsS "$BASE/" | grep -q '<div id="root">' || fail "home page"
curl -fsS -o /dev/null "$BASE/project/pizza" || fail "React Router page"
[ "$(curl -fsS "$BASE/version.txt")" = "$VERSION" ] || fail "version.txt"
echo "ok: React site"

# ---- Security headers (the site's "Live checks" page also checks these) ----
headers="$(curl -fsS -D - -o /dev/null "$BASE/" | tr -d '\r')"
for h in Strict-Transport-Security X-Content-Type-Options X-Frame-Options Referrer-Policy Content-Security-Policy; do
  echo "$headers" | grep -qi "^$h:" || fail "missing header $h"
done
if echo "$headers" | grep -qi '^Server:'; then fail "Server header should be hidden"; fi
echo "ok: security headers"

# ---- The Go program, reached through Caddy ----
# Check the reply text, not just the status code: the React fallback
# answers 200 to any path, so a 200 alone would prove nothing.
curl -fsS "$BASE/api/health" | grep -q "\"version\":\"$VERSION\"" || fail "/api/health"
echo "ok: /api/health reports $VERSION"

# The website checker must refuse private addresses without visiting them.
for target in localhost 169.254.169.254; do
  code="$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/scan?url=$target")"
  [ "$code" = 400 ] || fail "website check of $target got $code, want 400"
done
echo "ok: website checker refuses private addresses"

# The checker needs the trusted certificate list inside the server image.
docker cp smoke-server:/etc/ssl/certs/ca-certificates.crt - | tar -t >/dev/null 2>&1 \
  || fail "server image has no trusted certificate list"
echo "ok: server image has the trusted certificate list"

# ---- Sign in with GitHub demo ----
code="$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/me")"
[ "$code" = 401 ] || fail "/api/me without a session got $code, want 401"
curl -fsS "$BASE/api/auth/status" | grep -q '"enabled":true' || fail "sign-in should be on"
login="$(curl -s -D - -o /dev/null "$BASE/auth/github/login" | tr -d '\r')"
echo "$login" | grep -q '^HTTP/[0-9.]* 302' || fail "sign-in start should redirect"
echo "$login" | grep -qi '^location: https://github.com/login/oauth/authorize?' || fail "sign-in should go to GitHub"
echo "$login" | grep -i '^location:' | grep -q 'code_challenge_method=S256' || fail "sign-in must use PKCE"
echo "$login" | grep -i '^set-cookie: oauth_state=' | grep -i 'httponly' | grep -i 'secure' | grep -qi 'samesite=lax' \
  || fail "sign-in cookie must be HttpOnly, Secure and SameSite=Lax"
# A callback this browser never started is refused (and reaches Go, not React).
back="$(curl -s -D - -o /dev/null "$BASE/auth/github/callback?code=x&state=y" | tr -d '\r')"
echo "$back" | grep -qi '^location: /sign-in?error=expired' || fail "unstarted callback should be refused"
echo "ok: sign-in with GitHub (PKCE, safe cookies, refuses unstarted callbacks)"

code="$(curl -s -o /dev/null -w '%{http_code}' -X POST -d '{}' "$BASE/hooks/mail")"
[ "$code" = 401 ] || fail "unsigned webhook got $code, want 401"
echo "ok: unsigned webhook refused"

# "raw" is a tiny email with one attachment, hello.txt, sent as base64.
raw='From: test@example.com\r\nSubject: Smoke test\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=b\r\n\r\n--b\r\nContent-Type: text/plain\r\n\r\nHi\r\n--b\r\nContent-Type: text/plain; name=hello.txt\r\nContent-Disposition: attachment; filename=hello.txt\r\nContent-Transfer-Encoding: base64\r\n\r\naGVsbG8gYXR0YWNobWVudA==\r\n--b--\r\n'
body='{"messageId":"<smoke-test@example.com>","subject":"Smoke test","from":{"text":"Test <test@example.com>"},"session":{"recipient":"test@example.com"},"raw":"'"$raw"'"}'
sig="$(printf '%s' "$body" | openssl dgst -sha256 -hmac "$KEY" -hex | sed 's/^.* //')"
code="$(curl -s -o /dev/null -w '%{http_code}' -X POST \
  -H 'Content-Type: application/json' -H "X-Webhook-Signature: $sig" \
  --data-binary "$body" "$BASE/hooks/mail")"
[ "$code" = 200 ] || fail "signed webhook got $code, want 200"
saved="$(docker cp smoke-server:/data/mail - | tar -t)"
echo "$saved" | grep -q '\.json$' || fail "no email file saved"
echo "$saved" | grep -q '/01-hello\.txt$' || fail "attachment not extracted"
echo "ok: signed webhook saved to the mail volume, with its attachment"

echo "all smoke tests passed"
