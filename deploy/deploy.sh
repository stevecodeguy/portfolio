#!/bin/sh
# Lives on the server as ~/site/deploy.sh. Copy it by hand when it changes:
# it is the lock on the deploy key, so the deploy itself must not replace it.
#
# GitHub Actions logs in with a deploy key that can ONLY run this script
# (see the command="..." part of its line in ~/.ssh/authorized_keys).
#   - Whatever the workflow puts after the server address arrives here in
#     SSH_ORIGINAL_COMMAND. It must be the git commit hash to deploy.
#   - The workflow also sends its docker-compose.yml as this script's input.
#     It is only compared with the one here, never used. If they differ, the
#     deploy stops and you copy the new file over by hand. That file decides
#     what containers may do, up to reading the whole server's disk, so
#     a stolen deploy key must not be able to change it.
#
#   ssh steve@143.110.225.137 0e9184a5c0...  < deploy/docker-compose.yml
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

# Compare the compose file sent as input (if any) with the one here. Only
# the first 100 kB are read, so endless input can't fill the memory.
if [ ! -t 0 ]; then
  sent="$(head -c 100000)"
  if [ -n "$sent" ] && [ "$sent" != "$(cat docker-compose.yml)" ]; then
    echo "refused: docker-compose.yml in this version differs from the one on the server." >&2
    echo "Nothing was changed. Check the new file, then copy it from the laptop:" >&2
    echo "  scp deploy/docker-compose.yml stevecodeguy:site/" >&2
    echo "and run this deploy again." >&2
    exit 1
  fi
fi

# Check the file and download the images BEFORE changing anything. If a
# download fails, the script stops here and the site that is running now is
# left alone.
export IMAGE_TAG="$tag"
docker compose config -q
docker compose pull

# Everything is ready: keep the new version, then restart.
echo "IMAGE_TAG=$tag" > .env
docker compose up -d --remove-orphans # --remove-orphans: stop services no longer listed

# Keep the 5 newest versions of each site image, so a recent one can be
# rolled back to without downloading it again. Older ones are deleted so the
# disk doesn't fill up. The version just deployed is never deleted, even when
# it is an old one (a rollback). Older versions can still be downloaded.
for repo in ghcr.io/stevecodeguy/portfolio ghcr.io/stevecodeguy/portfolio-server; do
  docker image ls "$repo" --format '{{.CreatedAt}}	{{.Tag}}' | sort -r | tail -n +6 | cut -f2 |
    while read -r old; do
      [ "$old" = "$tag" ] || docker image rm "$repo:$old" >/dev/null || true
    done
done
docker image prune -f # also delete unnamed leftover images

echo "deployed $tag"
