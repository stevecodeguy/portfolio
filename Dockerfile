# Builds the two images that make up stevecodeguy.com:
#
#   --target server   the Go backend (email webhook, /api)
#   --target web      Caddy + the built React site (the default)

# ---- Turn the React source code into plain HTML, CSS and JS files ----
FROM node:22-alpine AS frontend
WORKDIR /app

# react-scripts 3.x (from 2020) uses an old hashing method that Node 17 and
# newer turn off by default. This switch turns it back on for the build only.
ENV NODE_OPTIONS=--openssl-legacy-provider

# Copy the package lists first, so Docker can reuse the installed packages
# when only the site's code changed.
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY frontend/ ./

# Run the tests once (CI=true stops the test runner from waiting for
# changes). If a test fails, the build stops here and nothing is deployed.
RUN CI=true npm test

# Put React's small start-up script in its own file instead of inside
# index.html, so the Content-Security-Policy in deploy/Caddyfile can forbid
# all inline scripts.
ENV INLINE_RUNTIME_CHUNK=false
RUN npm run build

# ---- Test and compile the Go backend ----
FROM golang:1.27-alpine AS server-build
WORKDIR /src
ENV CGO_ENABLED=0

COPY server/ ./
RUN go vet ./... && go test ./...

# The commit goes in after the tests, so a new commit doesn't make Docker
# re-run tests on unchanged code.
ARG GIT_SHA=dev
RUN go build -trimpath -ldflags "-s -w -X main.version=${GIT_SHA}" -o /out/server .

# The mail folder belongs to user 65532 (not root). When Docker first
# creates the mail volume, it copies this folder and its owner into it.
RUN mkdir -p /out/data/mail

# ---- The Go backend image: just the program, nothing else ----
FROM scratch AS server
LABEL org.opencontainers.image.source="https://github.com/stevecodeguy/portfolio"
COPY --from=server-build /out/server /server
COPY --from=server-build --chown=65532:65532 /out/data /data
# The list of trusted certificate authorities. The website checker
# (/api/scan) needs it to tell a valid HTTPS certificate from a fake one;
# without it, every site's certificate looks invalid.
COPY --from=server-build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
USER 65532:65532
EXPOSE 8080
ENTRYPOINT ["/server"]

# ---- The web image: Caddy with the built site inside ----
# (Last, so a plain "docker build ." still builds this one.)
FROM caddy:2-alpine AS web

# Links the image to the GitHub repo, so it shows up on the repo's page.
LABEL org.opencontainers.image.source="https://github.com/stevecodeguy/portfolio"

COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=frontend /app/build /srv

# The git commit this image was built from. The deploy job reads
# https://stevecodeguy.com/version.txt to prove the new version is live.
ARG GIT_SHA=dev
RUN echo "$GIT_SHA" > /srv/version.txt
