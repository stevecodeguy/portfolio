# stevecodeguy.com

Portfolio site for Steve Gilkes, a full-stack developer in Chilliwack, BC.

**Live site: [stevecodeguy.com](https://stevecodeguy.com)**

## What's in it

- **[Website checker](https://stevecodeguy.com/website-check):** type in a website and the server checks its HTTPS, certificate and security settings.
- **[Postgres Example](https://stevecodeguy.com/postgres):** check made-up paving equipment in and out, and see the SQL that runs. A PostgreSQL trigger saves every change in a history table.
- **[Sign in with GitHub](https://stevecodeguy.com/sign-in):** an OAuth 2.0 sign-in with a JWT session, written without sign-in packages.
- **Incoming email:** the server receives email for the domain, checks its signature, and saves the attachments.

Most of the code was written with Claude Code. [Checking AI code](https://stevecodeguy.com/ai-review) lists how it gets checked and some of the bugs that were found.

## Built with

| Part | Tools |
|---|---|
| Front end | React, TypeScript, Vite |
| Back end | Go, using the standard library and one package (the PostgreSQL driver) |
| Database | PostgreSQL |
| Web server | Caddy, which also gets the HTTPS certificates |
| Hosting | Docker Compose on an Ubuntu server |
| Deploys | GitHub Actions |

## Folders

| Folder | What it holds |
|---|---|
| [`frontend/`](frontend/README.md) | The React site |
| `server/` | The Go server and its tests |
| [`deploy/`](deploy/README.md) | Server setup, the Caddy and Docker Compose files, the deploy script and the smoke test |
| `.github/workflows/` | The build and deploy steps |

## Run it on your computer

Text and layout only, updating as you edit (needs Node.js 22 or newer):

```
cd frontend
npm ci
npm start
```

To make the website checker work there too, start the Go server in a second terminal (needs Go 1.27 or newer). The key can be any text:

```
cd server
FORWARD_EMAIL_WEBHOOK_KEY=local-only MAIL_DIR=/tmp/portfolio-mail go run .
```

The equipment and sign-in demos stay off, because they need a database and a GitHub app.

## Tests

```
cd frontend && npm test
cd server && go test ./...
```

The smoke test starts the whole site in Docker, with a database, and checks it. Run this from the main folder:

```
docker build --target web --build-arg GIT_SHA=local -t portfolio-web .
docker build --target server --build-arg GIT_SHA=local -t portfolio-server .
deploy/smoke-test.sh portfolio-web portfolio-server local
```

## Deploys

A pull request is built and tested. Merging to `master` does the same, then updates the live site and checks that it runs the new version. If a test fails, the live site doesn't change.

Server setup and how to go back to an older version are in [`deploy/README.md`](deploy/README.md).
