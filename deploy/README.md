# Deploying stevecodeguy.com

## How it works

1. A push to `master` starts the GitHub Actions workflow (`.github/workflows/deploy.yml`).
2. The workflow builds one Docker image: the Caddy web server with the built React site inside. The React tests (`frontend/src/App.test.js`) run during this build; if one fails, the build stops and nothing is deployed.
3. It starts that image, checks the home page, a React Router page and `/version.txt`, then publishes it to `ghcr.io/stevecodeguy/portfolio`, tagged with the commit hash.
4. It logs in to the server with a deploy key that can only run `~/site/deploy.sh`, and passes it the commit hash.
5. `deploy.sh` pulls that exact image and restarts the container.
6. The workflow then reads `https://stevecodeguy.com/version.txt` until it shows the new commit hash. If it never does, the run fails.

Pull requests only do steps 2–3, without publishing anything.

## Server layout

```
~/site/
  docker-compose.yml   copy of deploy/docker-compose.yml
  deploy.sh            copy of deploy/deploy.sh
  .env                 written by deploy.sh: IMAGE_TAG=<commit hash>
```

HTTPS certificates are kept in the Docker volume `site_caddy_data`.

## One-time setup

### On the server

Copy the two files (run from the repo folder on the laptop):

```
scp deploy/docker-compose.yml deploy/deploy.sh stevecodeguy:~/site/
ssh stevecodeguy 'chmod +x ~/site/deploy.sh && rm -f ~/site/Caddyfile'
```

Add the deploy key's public half to `~/.ssh/authorized_keys`, locked to the script:

```
command="/home/steve/site/deploy.sh",restrict ssh-ed25519 AAAA... github-actions-deploy
```

`restrict` turns off everything else the key could do (no shell, no port forwarding, no file copying). The `steve` user is in the `docker` group, which is as powerful as root, so this key must stay locked down.

### On GitHub

- Secret `DEPLOY_SSH_KEY`: the deploy key's private half.
- Variable `DEPLOY_KNOWN_HOSTS`: the server's public host key line, from `ssh-keygen -F 143.198.35.19`.
- After the first image is published: make the `portfolio` package public (Package settings → Change visibility), so the server can download it without logging in.

## Rolling back

Run an older version by passing its commit hash on the server:

```
SSH_ORIGINAL_COMMAND=<old-commit-hash> ~/site/deploy.sh
```
