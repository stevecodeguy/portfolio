# Deploying stevecodeguy.com

## What runs on the server

```
internet ──HTTPS──▶ caddy container ──┬─ /api/*, /hooks/*  ──▶ server container (Go)
                                      │                            │
                                      │                            └─▶ db container (PostgreSQL)
                                      └─ everything else  ──▶ the React site (inside the caddy image)
```

- **caddy** (`ghcr.io/stevecodeguy/portfolio`): HTTPS, the built React site, and passing backend paths to Go.
- **server** (`ghcr.io/stevecodeguy/portfolio-server`): the Go program in `server/`. It has no open ports; only Caddy can reach it.
- **db** (`postgres:17-alpine`): made-up data for the equipment demo at `/postgres`. Only the Go server can reach it. If it stops, only that demo stops; the site and incoming email carry on.

## How a deploy works

1. A push to `master` starts the GitHub Actions workflow (`.github/workflows/deploy.yml`).
2. The workflow builds both images. The React tests (`frontend/src/**/*.test.tsx`) and the Go tests (`server/*_test.go`) run during the builds; if one fails, nothing is deployed.
3. `deploy/smoke-test.sh` starts both images together and checks the site, `/api/health`, the equipment demo and the email webhook through Caddy.
4. Both images are published to ghcr.io, tagged with the commit hash.
5. The workflow logs in to the server with a deploy key that can only run `~/site/deploy.sh`. It passes the commit hash, and sends `deploy/docker-compose.yml` as the script's input, to be compared.
6. `deploy.sh` stops if that compose file differs from the one on the server (see [Changing docker-compose.yml](#changing-docker-composeyml)). Otherwise it downloads those exact images and restarts the containers. If anything fails before the restart, the running site is left alone.
7. The workflow reads `https://stevecodeguy.com/version.txt` and `/api/health` until both show the new commit hash. If they never do, the run fails.

Pull requests only do steps 2–3, without publishing anything.

## Server layout

```
~/site/
  docker-compose.yml   copied by hand (from deploy/docker-compose.yml); see below
  deploy.sh            copied by hand (from deploy/deploy.sh); see below
  server.env           made by hand, never in git: FORWARD_EMAIL_WEBHOOK_KEY=...,
                       GITHUB_CLIENT_ID=..., GITHUB_CLIENT_SECRET=...
  db.env               made by hand, never in git: POSTGRES_PASSWORD=...
  .env                 written by deploy.sh: IMAGE_TAG=<commit hash>
```

Docker volumes:

- `site_caddy_data`: HTTPS certificates.
- `site_db_data`: the equipment demo's database. Nothing in it is real; the Go server builds the tables again at every start.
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

Check that the server has the same file as the repo (run from the repo folder on the laptop). The two long numbers must match:

```
sha256sum deploy/deploy.sh
ssh stevecodeguy sha256sum site/deploy.sh
```

#### Changing docker-compose.yml

This file decides what the containers may do, up to reading the server's whole disk. So the deploy key can't change it: a deploy whose file differs from the server's stops, and the running site is left alone. When you change it, copy it **before** merging (run from the repo folder on the laptop). The containers keep running as they are until the next deploy:

```
scp deploy/docker-compose.yml stevecodeguy:site/
```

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

Create the database password file. **This must exist before the first deploy that includes the database.** Without it, `deploy.sh` stops before changing anything and the running site is left alone. Run this on the laptop. It logs in to the server, makes a random password there without showing it, and refuses to replace a file that already exists:

```
ssh stevecodeguy 'cd ~/site && test ! -e db.env && umask 077 && echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)" > db.env; ls -l ~/site/db.env'
```

PostgreSQL only reads this password the first time it starts with an empty volume. To change it later, empty the volume too (the data is made up, so nothing is lost):

```
ssh stevecodeguy
cd ~/site
docker compose rm -sf db
docker volume rm site_db_data
echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)" > db.env
docker compose up -d
```

### On GitHub

- Secret `DEPLOY_SSH_KEY`: the deploy key's private half.
- Variable `DEPLOY_KNOWN_HOSTS`: the server's public host key line, from `ssh-keygen -F 143.110.225.137`.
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

## Limits on received email

- All saved email together may use 5 GB (`defaultMaxStored` in `server/mail.go`). After that, new email is refused with "try again later" and the server log says `the mail folder is full`. Nothing is ever deleted automatically, and **nothing warns you except the log**.
- At most 100 attachments of one email are saved as separate files. The rest are still inside its `.json` file.
- 20 uploads can arrive at once, 4 from any one address, each within 60 seconds.

See how much is used (on the laptop):

```
ssh stevecodeguy 'docker system df -v | grep mail_data'
```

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

The server keeps the 5 newest versions, so going back to one of those is quick. An older version is downloaded again from GitHub's image store first, which takes a little longer. Each deploy deletes the versions older than the newest 5, but never the one it just put live.
