# Deploying stevecodeguy.com

## What runs on the server

```
internet ──HTTPS──▶ caddy container ──┬─ /api/*, /hooks/*  ──▶ server container (Go)
                                      └─ everything else  ──▶ the React site (inside the caddy image)
```

- **caddy** (`ghcr.io/stevecodeguy/portfolio`): HTTPS, the built React site, and passing backend paths to Go.
- **server** (`ghcr.io/stevecodeguy/portfolio-server`): the Go program in `server/`. It has no open ports; only Caddy can reach it.

## How a deploy works

1. A push to `master` starts the GitHub Actions workflow (`.github/workflows/deploy.yml`).
2. The workflow builds both images. The React tests (`frontend/src/App.test.js`) and the Go tests (`server/*_test.go`) run during the builds; if one fails, nothing is deployed.
3. `deploy/smoke-test.sh` starts both images together and checks the site, `/api/health` and the email webhook through Caddy.
4. Both images are published to ghcr.io, tagged with the commit hash.
5. The workflow logs in to the server with a deploy key that can only run `~/site/deploy.sh`. It passes the commit hash, and sends `deploy/docker-compose.yml` as the script's input.
6. `deploy.sh` checks the new compose file and downloads those exact images. Only if both work does it replace the compose file and restart the containers. If anything fails before that, the running site is left alone.
7. The workflow reads `https://stevecodeguy.com/version.txt` and `/api/health` until both show the new commit hash. If they never do, the run fails.

Pull requests only do steps 2–3, without publishing anything.

## Server layout

```
~/site/
  docker-compose.yml   sent by every deploy (from deploy/docker-compose.yml)
  deploy.sh            copied by hand (from deploy/deploy.sh); see below
  server.env           made by hand, never in git: FORWARD_EMAIL_WEBHOOK_KEY=...,
                       GITHUB_CLIENT_ID=..., GITHUB_CLIENT_SECRET=...
  .env                 written by deploy.sh: IMAGE_TAG=<commit hash>
```

Docker volumes:

- `site_caddy_data`: HTTPS certificates.
- `site_mail_data`: every received email, in `/data/mail`:
  - `<id>.json`: the whole email as Forward Email sent it, including the original message in the `raw` field.
  - `<id>/01-photo.png`, `<id>/02-report.pdf`, ...: its attachments as normal files (only if it has any).

## One-time setup

### On the server

Copy `deploy.sh` (run from the repo folder on the laptop). Do this again whenever `deploy/deploy.sh` changes. It is the lock on the deploy key, so the deploy can't replace it:

```
scp deploy/deploy.sh stevecodeguy:~/site/
ssh stevecodeguy 'chmod +x ~/site/deploy.sh'
```

`docker-compose.yml` doesn't need copying: every deploy sends it.

Add the deploy key's public half to `~/.ssh/authorized_keys`, locked to the script:

```
command="/home/steve/site/deploy.sh",restrict ssh-ed25519 AAAA... github-actions-deploy
```

`restrict` turns off everything else the key could do (no shell, no port forwarding, no file copying). The `steve` user is in the `docker` group, which is as powerful as root, so this key must stay locked down.

Create the webhook key file. The key is Forward Email's "Webhook Signature Payload Verification Key" (My Account → Domains → Settings):

```
ssh stevecodeguy
cd ~/site
touch server.env && chmod 600 server.env
nano server.env        # one line: FORWARD_EMAIL_WEBHOOK_KEY=<the key>
```

### On GitHub

- Secret `DEPLOY_SSH_KEY`: the deploy key's private half.
- Variable `DEPLOY_KNOWN_HOSTS`: the server's public host key line, from `ssh-keygen -F 143.198.35.19`.
- After an image is published for the first time: make its package public (Package settings → Change visibility), so the server can download it without logging in. This applies to both `portfolio` and `portfolio-server`.

### On Forward Email

Add this as a recipient of an alias, next to the mailbox:

```
https://stevecodeguy.com/hooks/mail?attachments=false
```

`?attachments=false` keeps attachments out of the JSON, where they would be several times their real size. The full original email, attachments included, is still in the `raw` field, and the Go server saves each attachment from it as a normal file.

Try it on a throwaway alias (like `hooktest@`) before adding it to a real one.

### Sign in with GitHub demo (optional)

The `/sign-in` page works only once these two settings are in `server.env`. Without them the site runs normally, and the page says sign-in isn't switched on.

1. **On github.com (web browser):** Settings → Developer settings → OAuth Apps → New OAuth App.
   - Application name: `stevecodeguy.com`
   - Homepage URL: `https://stevecodeguy.com`
   - Authorization callback URL: `https://stevecodeguy.com/auth/github/callback`
   - Leave "Enable Device Flow" off.
2. **Still on github.com:** on the new app's page, copy the **Client ID**, then click **Generate a new client secret** and copy it. GitHub shows the secret only once.
3. **On the server:** add both to `server.env`, then restart the Go container so it reads them:

```
ssh stevecodeguy
cd ~/site
nano server.env        # add two lines:
                       # GITHUB_CLIENT_ID=<the client ID>
                       # GITHUB_CLIENT_SECRET=<the client secret>
docker compose up -d server
```

The session tokens (JWTs) are signed with a random key made each time the Go server starts, so there's no third secret to keep. Each deploy or restart signs everyone out.

To turn sign-in off again, remove the two lines and run `docker compose up -d server`. To cancel the app completely, delete it on GitHub.

## Looking at received email

```
ssh stevecodeguy
docker compose -f ~/site/docker-compose.yml logs server     # one line per email
docker compose -f ~/site/docker-compose.yml cp server:/data/mail ./mail   # copy the files out
```

Emails saved before attachment saving existed (or whose attachments couldn't be read) can be processed later. It skips emails that already have an attachment folder:

```
docker compose -f ~/site/docker-compose.yml exec server /server extract-attachments
```

## Rolling back

Run an older version by passing its commit hash on the server:

```
SSH_ORIGINAL_COMMAND=<old-commit-hash> ~/site/deploy.sh
```
