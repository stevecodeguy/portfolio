#!/bin/sh
# Starts both images together with a PostgreSQL database, like on the server but on plain HTTP, and
# checks them through Caddy. GitHub Actions runs this on every build. It
# also works on a laptop:
#
#   deploy/smoke-test.sh <web-image> <server-image> <expected-version>
#
# It uses a made-up webhook key, database password and GitHub app settings. The real ones are
# only on the server.
set -eu

WEB_IMAGE="$1"
SERVER_IMAGE="$2"
VERSION="$3"
KEY="smoke-test-key-not-a-real-secret"
BASE="http://localhost:18080"

cleanup() {
  docker rm -f smoke-slow smoke-web smoke-server smoke-db >/dev/null 2>&1 || true
  docker network rm smoke-net smoke-db-net >/dev/null 2>&1 || true
  docker volume rm smoke-mail smoke-db-data >/dev/null 2>&1 || true
}
fail() {
  echo "FAILED: $*" >&2
  echo "---- Go server log ----" >&2
  docker logs smoke-server >&2 || true
  echo "---- Database log ----" >&2
  docker logs smoke-db >&2 || true
  echo "---- Caddy log ----" >&2
  docker logs smoke-web >&2 || true
  exit 1
}
cleanup
trap cleanup EXIT

docker network create smoke-net >/dev/null
# The database gets its own network, like in docker-compose.yml. The image
# and settings here should match that file.
docker network create --internal smoke-db-net >/dev/null
docker run -d --name smoke-db --network smoke-db-net --network-alias db \
  -e POSTGRES_PASSWORD=smoke-not-a-real-password -e POSTGRES_DB=equipment \
  -v smoke-db-data:/var/lib/postgresql/data --memory 160m \
  postgres:17-alpine postgres -c shared_buffers=16MB -c max_connections=15 >/dev/null

# A fresh named volume, just like the first deploy on the server. This
# proves the non-root Go program can write to it.
docker create --name smoke-server --network smoke-net --network-alias server \
  -e FORWARD_EMAIL_WEBHOOK_KEY="$KEY" \
  -e GITHUB_CLIENT_ID=smoke-client-id -e GITHUB_CLIENT_SECRET=smoke-not-a-real-secret \
  -e DB_HOST=db -e POSTGRES_PASSWORD=smoke-not-a-real-password \
  -v smoke-mail:/data "$SERVER_IMAGE" >/dev/null
docker network connect smoke-db-net smoke-server
docker start smoke-server >/dev/null
docker run -d --name smoke-web --network smoke-net -p 18080:8080 \
  -e SITE_ADDRESS=:8080 -e WWW_ADDRESS=:8081 "$WEB_IMAGE" >/dev/null

# Wait (up to 15 seconds) until Caddy and the Go program both answer.
for i in $(seq 1 30); do
  curl -fsS "$BASE/api/health" >/dev/null 2>&1 && break
  sleep 0.5
done

# ---- The React site ----
curl -fsS "$BASE/" | grep -q '<div id="root">' || fail "home page"
curl -fsS -o /dev/null "$BASE/demos" || fail "React Router page"
[ "$(curl -fsS "$BASE/version.txt")" = "$VERSION" ] || fail "version.txt"
# The page's own script must load, and browsers may keep it for a year.
script="$(curl -fsS "$BASE/" | grep -o '/static/[^"]*\.js' | head -n 1)"
[ -n "$script" ] || fail "no script in the page"
curl -fsS -D - -o /dev/null "$BASE$script" | grep -qi 'cache-control:.*immutable' || fail "script missing or not cached: $script"
# The Content-Security-Policy would block both of these.
if curl -fsS "$BASE/" | grep '<script' | grep -qv 'src='; then fail "inline script in the page"; fi
style="$(curl -fsS "$BASE/" | grep -o '/static/[^"]*\.css' | head -n 1)"
if curl -fsS "$BASE$style" | grep -q 'url(.\{0,1\}data:font'; then fail "font written into the styles"; fi
echo "ok: React site"

# ---- Security headers (the site's Demos page also checks these) ----
headers="$(curl -fsS -D - -o /dev/null "$BASE/" | tr -d '\r')"
for h in Strict-Transport-Security X-Content-Type-Options X-Frame-Options Referrer-Policy Content-Security-Policy; do
  echo "$headers" | grep -qi "^$h:" || fail "missing header $h"
done
if echo "$headers" | grep -qi '^Server:'; then fail "Server header should be hidden"; fi
echo "$headers" | grep -qi '^X-Frame-Options: DENY' || fail "other sites could frame the home page"
echo "ok: security headers"

# ---- Résumé: a real PDF, and the only file that may be shown in a frame ----
resume="$(curl -fsS -D - -o /dev/null "$BASE/resume.pdf" | tr -d '\r')"
echo "$resume" | grep -qi '^Content-Type: application/pdf' || fail "resume.pdf is missing"
echo "$resume" | grep -qi '^X-Frame-Options: SAMEORIGIN' || fail "the résumé page can't show resume.pdf"
echo "$resume" | grep -qF 'filename="Steve Gilkes - Software Developer Resume.pdf"' || fail "resume.pdf would be saved under the wrong name"
[ "$(echo "$resume" | grep -ci '^Content-Security-Policy:')" = 1 ] || fail "resume.pdf needs exactly one security policy"
echo "ok: résumé"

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

# ---- Equipment demo, on a real PostgreSQL ----
# A brand-new database needs a few seconds (up to 45 here) to start.
for i in $(seq 1 90); do
  curl -fsS "$BASE/api/equipment" >/dev/null 2>&1 && break
  sleep 0.5
done
post() { # prints the reply, then the status code on its own line
  curl -s -w '\n%{http_code}\n' -X POST -H 'Content-Type: application/json' -d "${2:-}" "$BASE/api/equipment/$1"
}
rows() { # how many machines are in a list: all, available or out
  curl -fsS "$BASE/api/equipment?show=$1" | grep -o '"code":' | wc -l
}
[ "$(rows all)" -eq 12 ] || fail "equipment list should have 12 machines"
[ "$(rows available)" -eq 7 ] && [ "$(rows out)" -eq 5 ] || fail "equipment should start as 7 in, 5 out"
curl -fsS "$BASE/api/equipment?show=out" | grep -q '"sql":"SELECT e.id' || fail "the reply should include the query"
curl -fsS "$BASE/api/equipment/crews" | grep -q 'Paving Crew A' || fail "crew list"

history() { # runs SQL about the history as the admin user
  docker exec smoke-db psql -U postgres -d equipment -Atc "$1"
}
curl -fsS "$BASE/api/equipment/history" | grep -q '"history":\[\]' || fail "the history should start empty"

# Machine 2 is free. Ten people ask for it at once: exactly one may get it.
race="$(for i in 1 2 3 4 5 6 7 8 9 10; do post 2/checkout '{"crew":1}' | tail -n 1 & done; wait)"
[ "$(echo "$race" | grep -c 200)" -eq 1 ] && [ "$(echo "$race" | grep -c 409)" -eq 9 ] \
  || fail "ten check-outs at once should give one 200 and nine 409s, got: $(echo $race)"
[ "$(rows out)" -eq 6 ] || fail "the check-out was not saved"
# Ten asked and one got it, so the history function must have saved one row.
[ "$(history "SELECT equipment_id, old_crew_id, new_crew_id FROM equipment_history")" = "2||1" ] \
  || fail "the check-out should be in the history once"
# Due three days from today, where today is the date in BC.
due="$(docker exec smoke-db psql -U postgres -d equipment -Atc \
  "SELECT due_back = (now() AT TIME ZONE 'America/Vancouver')::date + 3 FROM equipment WHERE id = 2")"
[ "$due" = t ] || fail "the due date should be three days from today in BC"
post 2/return | tail -n 1 | grep -q 200 || fail "return"
post 2/return | tail -n 1 | grep -q 409 || fail "returning twice should be refused"
[ "$(history "SELECT old_crew_id, new_crew_id FROM equipment_history ORDER BY id")" = "$(printf '|1\n1|')" ] \
  || fail "the return should be in the history once"
curl -fsS "$BASE/api/equipment/history" | grep -q '"code":"PV-02","name":"Wheeled asphalt paver","oldCrew":"Paving Crew A","newCrew":null' \
  || fail "the history reply should start with the return"
curl -fsS "$BASE/api/equipment/history" | grep -q 'CREATE OR REPLACE FUNCTION' || fail "the history reply should include the function"
post 2/checkout '{"crew":99}' | tail -n 1 | grep -q 400 || fail "unknown crew should be refused"
# SQL typed where a number belongs must be refused, and change nothing.
post '2%20OR%201=1/return' | tail -n 1 | grep -q 400 || fail "SQL in the id should be refused"
post 2/checkout '{"crew":"1; DROP TABLE equipment"}' | tail -n 1 | grep -q 400 || fail "SQL in the crew should be refused"
post 2/checkout '{"crew":1}' >/dev/null
post reset | tail -n 1 | grep -q 200 || fail "reset"
[ "$(rows out)" -eq 5 ] || fail "reset should go back to 5 out"
echo "ok: equipment check-out, return, reset, and ten at once"

# 150 more changes: the history must stop at 100 rows.
history "DO \$\$ BEGIN FOR i IN 1..75 LOOP
  UPDATE equipment SET crew_id = 1, checked_out_at = now(), due_back = CURRENT_DATE WHERE id = 2;
  UPDATE equipment SET crew_id = NULL, checked_out_at = NULL, due_back = NULL WHERE id = 2;
END LOOP; END \$\$" >/dev/null
[ "$(history "SELECT count(*) FROM equipment_history")" -eq 100 ] || fail "the history should keep 100 rows"
echo "ok: every change is in the history, which stops at 100 rows"

# The website's database user must not be able to do more than the demo needs.
# First prove this way of asking works at all, with something it may do.
docker exec smoke-db psql -U postgres -d equipment -q -v ON_ERROR_STOP=1 \
  -c "SET ROLE equipment_app" -c "SELECT count(*) FROM equipment" >/dev/null || fail "the website's database user can't read"
for sql in "DELETE FROM equipment" "DROP TABLE equipment" "UPDATE equipment SET name = 'x'" "INSERT INTO crews VALUES (9, 'x')" "CREATE TABLE x (a int)" \
  "INSERT INTO equipment_history (equipment_id) VALUES (1)" "DELETE FROM equipment_history" "UPDATE equipment_history SET new_crew_id = 1"; do
  if docker exec smoke-db psql -U postgres -d equipment -q -v ON_ERROR_STOP=1 \
    -c "SET ROLE equipment_app" -c "$sql" >/dev/null 2>&1; then
    fail "the website's database user was allowed to run: $sql"
  fi
done
echo "ok: the website's database user can't delete, drop, rename, add or edit the history"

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

# ---- One stranger can't block real email ----
# 30 uploads that start and then stall, from another address (a container on
# the same network). Before, two of these blocked every real email.
docker run -d --name smoke-slow --network smoke-net --entrypoint sh "$WEB_IMAGE" -c '
  fake=$(printf "ab%.0s" $(seq 32))
  for i in $(seq 30); do
    { printf "POST /hooks/mail HTTP/1.1\r\nHost: x\r\nX-Webhook-Signature: %s\r\nContent-Length: 1000\r\n\r\n{" "$fake"; sleep 30; } | nc smoke-web 8080 &
  done; wait' >/dev/null
sleep 3
docker logs smoke-server 2>&1 | grep -q "too many uploads at once" || fail "the slow uploads didn't reach the server"
code="$(curl -s -o /dev/null -w '%{http_code}' -X POST \
  -H 'Content-Type: application/json' -H "X-Webhook-Signature: $sig" \
  --data-binary "$body" "$BASE/hooks/mail")"
[ "$code" = 200 ] || fail "real email during slow uploads got $code, want 200"
docker rm -f smoke-slow >/dev/null
echo "ok: real email still arrives while a stranger holds uploads open"

# ---- With the database gone, everything else must carry on ----
docker stop smoke-db >/dev/null
code="$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/equipment")"
[ "$code" = 503 ] || fail "equipment without a database got $code, want 503"
code="$(curl -s -o /dev/null -w '%{http_code}' -X POST \
  -H 'Content-Type: application/json' -H "X-Webhook-Signature: $sig" \
  --data-binary "$body" "$BASE/hooks/mail")"
[ "$code" = 200 ] || fail "webhook without a database got $code, want 200"
echo "ok: email still works with the database stopped"

echo "all smoke tests passed"
