#!/bin/sh
# Lives on the server as ~/site/deploy.sh.
#
# GitHub Actions logs in with a deploy key that can ONLY run this script
# (see the command="..." part of its line in ~/.ssh/authorized_keys).
# Whatever the workflow puts after the server address arrives here in
# SSH_ORIGINAL_COMMAND. It must be the git commit hash to deploy:
#
#   ssh steve@143.198.35.19 0e9184a5c0...   (40 characters)
#
# To roll back by hand on the server, pass an older commit hash:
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
echo "IMAGE_TAG=$tag" > .env

docker compose pull
docker compose up -d
docker image prune -f # delete old images so the disk doesn't fill up

echo "deployed $tag"
