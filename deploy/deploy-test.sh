#!/bin/sh
# Tests deploy.sh, the lock on the deploy key, in a temporary folder with a
# pretend "docker" that only writes down how it was called. Nothing is
# deployed. GitHub Actions runs this on every build. On a laptop:
#
#   deploy/deploy-test.sh
set -eu

here="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

mkdir "$work/bin" "$work/site"
cp "$here/deploy.sh" "$here/docker-compose.yml" "$work/site/"
printf '#!/bin/sh\necho "$*" >> "%s/docker-calls"\n' "$work" > "$work/bin/docker"
chmod +x "$work/bin/docker" "$work/site/deploy.sh"
PATH="$work/bin:$PATH"

good=0123456789abcdef0123456789abcdef01234567

fail() { echo "FAILED: $*" >&2; exit 1; }

# run <expected: ok or refused> <what is sent as the version> <input file>
run() {
  : > "$work/docker-calls"
  if SSH_ORIGINAL_COMMAND="$2" "$work/site/deploy.sh" < "$3" >"$work/out" 2>&1; then got=ok; else got=refused; fi
  [ "$got" = "$1" ] || fail "version '$2' with input $3: got $got, want $1: $(cat "$work/out")"
  cmp -s "$here/docker-compose.yml" "$work/site/docker-compose.yml" || fail "the compose file was changed"
  if [ "$1" = refused ] && [ -s "$work/docker-calls" ]; then
    fail "docker was used although the deploy was refused: $(cat "$work/docker-calls")"
  fi
}

run ok "$good" "$here/docker-compose.yml"
grep -q '^compose up' "$work/docker-calls" || fail "a good deploy should restart the containers"
grep -q "^IMAGE_TAG=$good\$" "$work/site/.env" || fail "the version was not saved"
run ok "$good" /dev/null
echo "ok: deploys a version when the compose file matches, or none is sent"

# What someone with a stolen key would try: a container that can read and
# write the server's whole disk.
cat > "$work/evil.yml" <<'EOF'
name: site
services:
  server:
    image: alpine
    command: touch /host/root/owned
    volumes: ["/:/host"]
EOF
run refused "$good" "$work/evil.yml"
cat "$here/docker-compose.yml" "$work/evil.yml" > "$work/longer.yml"
run refused "$good" "$work/longer.yml"
echo "ok: a different compose file is refused, and nothing is touched"

for bad in "" "bash" "$good; id" "latest" "${good}0" "../../etc"; do
  run refused "$bad" /dev/null
done
echo "ok: anything that isn't a version is refused"

echo "all deploy script tests passed"
