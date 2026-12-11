# Builds one image that holds the whole website: the Caddy web server,
# its settings, and the built React site.

# ---- Stage 1: turn the React source code into plain HTML, CSS and JS files ----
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

RUN npm run build

# ---- Stage 2: the image that actually runs on the server ----
FROM caddy:2-alpine

# Links the image to the GitHub repo, so it shows up on the repo's page.
LABEL org.opencontainers.image.source="https://github.com/stevecodeguy/portfolio"

COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=frontend /app/build /srv

# The git commit this image was built from. The deploy job reads
# https://stevecodeguy.com/version.txt to prove the new version is live.
ARG GIT_SHA=dev
RUN echo "$GIT_SHA" > /srv/version.txt
