#!/bin/sh
# Lives on the server as ~/site/deploy.sh. Copy it by hand when it changes:
# it is the lock on the deploy key, so the deploy itself must not replace it.
#
# GitHub Actions logs in with a deploy key that can ONLY run this script
# (see the command="..." part of its line in ~/.ssh/authorized_keys).
#   - Whatever the workflow puts after the server address arrives here in
#     SSH_ORIGINAL_COMMAND. It must be the git commit hash to deploy.
#   - The workflow sends the new docker-compose.yml as this script's input.
#
#   ssh steve@143.198.35.19 0e9184a5c0...  < deploy/docker-compose.yml
#
# To roll back by hand on the server, pass an older commit hash. Run from a
# terminal, nothing is sent as input, so the current compose file is kept:
#
#   SSH_ORIGINAL_COMMAND=<old-hash> ~/site/deploy.sh
set -eu

tag="${SSH_ORIGINAL_COMMAND:-}"

# Accept only a full commit hash: exactly 40 characters of 0-9 and a-f.
# Anything else is refused, so the key can't be used to run other commands.
case "$tag" in
  "" | *[!0-9a-f]*) echo "refused: expected a 40-character commit hash" >&2; exit 1 ;;
esac
if [ "${#tag}" -ne 40 ]; then
  echo "refused: expected a 40-character commit hash" >&2; exit 1
fi

cd "$(dirname "$0")"

# Save the compose file sent as input (if any) next to the current one.
# The "name: site" line inside it keeps the project name the same, so the
# temporary file name doesn't matter.
new_compose=""
cleanup() {
  if [ -n "$new_compose" ]; then rm -f "$new_compose"; fi
}
trap cleanup EXIT
if [ ! -t 0 ]; then
  new_compose="$(mktemp ./.docker-compose.new.XXXXXX)"
  cat > "$new_compose"
  if [ ! -s "$new_compose" ]; then # nothing was sent
    rm -f "$new_compose"
    new_compose=""
  fi
fi
compose_file="${new_compose:-docker-compose.yml}"

# Check the file and download the images BEFORE changing anything. If the
# file is broken or a download fails, the script stops here and the site
# that is running now is left alone.
export IMAGE_TAG="$tag"
docker compose -f "$compose_file" config -q
docker compose -f "$compose_file" pull

# Everything is ready: keep the new file and version, then restart.
if [ -n "$new_compose" ]; then
  mv "$new_compose" docker-compose.yml
  new_compose=""
  echo "updated docker-compose.yml"
fi
echo "IMAGE_TAG=$tag" > .env
docker compose up -d --remove-orphans # --remove-orphans: stop services no longer listed
docker image prune -f # delete old images so the disk doesn't fill up

echo "deployed $tag"
