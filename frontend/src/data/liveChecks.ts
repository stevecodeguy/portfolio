// This site's own back-end checks, shown on the Demos page when the
// site being checked is stevecodeguy.com. Each one sends a real request from
// the visitor's browser to the server that sent them this page, and compares
// the reply with what should happen.
//
// The general website checks (HTTPS, certificate, security headers) are run
// by the Go server instead, for any site: see server/scan.go.
//
// Every check has:
//   title    what it proves, in plain words
//   why      one sentence on why it matters
//   request  the request it sends, shown on the page
//   expect   what a correct reply looks like
//   code     link to the code or setting that makes it true
//   run      async function; returns { pass, got }
//
// Only fetch features that work everywhere are used (status, json, text,
// headers.get), so the tests can stand in a fake fetch.

import type { Health } from '../api';

export type OwnCheck = {
  id: string;
  title: string;
  why: string;
  request: string;
  expect: string;
  code: string;
  run: () => Promise<{ pass: boolean; got: string }>;
};

const repo = 'https://github.com/stevecodeguy/portfolio/blob/master';

// fetch, but never from the browser's cache: always ask the server.
function ask(path: string, options: RequestInit = {}) {
  return fetch(path, { cache: 'no-store', ...options });
}

function shortVersion(v: string) {
  return /^[0-9a-f]{40}$/.test(v) ? v.slice(0, 7) : v;
}

// A signature that looks real (64 hex characters) but is not. It is meant
// to be fake, so plain Math.random is fine here.
function forgedSignature() {
  let hex = '';
  while (hex.length < 64) hex += Math.floor(Math.random() * 16).toString(16);
  return hex;
}

// base64url, the text form JWTs use: base64 with - and _ and no padding.
function base64url(text: string) {
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// A JWT (JSON Web Token) that claims to be "admin". It is built in the
// browser, so it can't have the server's signature.
function fakeToken(alg: string, signature: string) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg, typ: 'JWT' }));
  const claims = base64url(JSON.stringify({
    iss: 'https://stevecodeguy.com', sub: 'github:1', login: 'admin', iat: now, exp: now + 3600,
  }));
  return `${header}.${claims}.${signature}`;
}

const liveChecks: OwnCheck[] = [
  {
    id: 'up',
    title: 'The back end is running',
    why: 'The Go server answers a health check, the same way monitoring tools would ask.',
    request: 'GET /api/health',
    expect: '200, status "ok"',
    code: `${repo}/server/main.go`,
    run: async () => {
      const res = await ask('/api/health');
      const body = (await res.json()) as Health;
      return {
        pass: res.status === 200 && body.status === 'ok',
        got: `${res.status}, status "${body.status}", version ${shortVersion(body.version)}`,
      };
    },
  },
  {
    id: 'same-release',
    title: 'Front end and back end are the same release',
    why: 'Both halves are built from one commit and deployed together, so they never drift apart.',
    request: 'GET /version.txt and GET /api/health',
    expect: 'the same commit id',
    code: `${repo}/.github/workflows/deploy.yml`,
    run: async () => {
      const web = (await (await ask('/version.txt')).text()).trim();
      const api = ((await (await ask('/api/health')).json()) as Health).version;
      return {
        pass: web !== '' && web === api,
        got: `web ${shortVersion(web)}, server ${shortVersion(api)}`,
      };
    },
  },
  {
    id: 'unsigned',
    title: 'Email webhook refuses unsigned requests',
    why: 'Only the email service knows the secret key, so a request without a signature is turned away.',
    request: 'POST /hooks/mail (no signature)',
    expect: '401 Unauthorized',
    code: `${repo}/server/mail.go`,
    run: async () => {
      const res = await ask('/hooks/mail', { method: 'POST', body: '{}' });
      return { pass: res.status === 401, got: String(res.status) };
    },
  },
  {
    id: 'forged',
    title: 'Email webhook refuses a forged signature',
    why: 'A made-up signature fails the HMAC check, so nobody can pretend to be the email service.',
    request: 'POST /hooks/mail (random signature)',
    expect: '401 Unauthorized',
    code: `${repo}/server/mail.go`,
    run: async () => {
      const res = await ask('/hooks/mail', {
        method: 'POST',
        body: '{}',
        headers: { 'X-Webhook-Signature': forgedSignature() },
      });
      return { pass: res.status === 401, got: String(res.status) };
    },
  },
  {
    id: 'method',
    title: 'Email webhook only accepts POST',
    why: 'Anything else is refused before any of the webhook’s code runs.',
    request: 'GET /hooks/mail',
    expect: '405 Method Not Allowed',
    code: `${repo}/server/main.go`,
    run: async () => {
      const res = await ask('/hooks/mail');
      return { pass: res.status === 405, got: String(res.status) };
    },
  },
  {
    id: 'unknown-api',
    title: 'Unknown API addresses get a real 404',
    why: 'API mistakes are reported as errors, not hidden behind the web page.',
    request: 'GET /api/does-not-exist',
    expect: '404 Not Found',
    code: `${repo}/deploy/Caddyfile`,
    run: async () => {
      const res = await ask('/api/does-not-exist');
      return { pass: res.status === 404, got: String(res.status) };
    },
  },
  {
    id: 'pages',
    title: 'Every page address works directly',
    why: 'Opening or refreshing a link like /demos loads the site instead of an error.',
    request: 'GET /demos',
    expect: '200, a web page',
    code: `${repo}/deploy/Caddyfile`,
    run: async () => {
      const res = await ask('/demos');
      const type = res.headers.get('content-type') || '';
      return {
        pass: res.status === 200 && type.includes('text/html'),
        got: `${res.status}, ${type.split(';')[0] || 'no type'}`,
      };
    },
  },
  {
    id: 'me-anon',
    title: 'Signed-in pages need a sign-in',
    why: 'Asking “who am I?” without a session token gets turned away, not a guess.',
    request: 'GET /api/me (no cookie)',
    expect: '401 Unauthorized',
    code: `${repo}/server/auth.go`,
    run: async () => {
      const res = await ask('/api/me', { credentials: 'omit' });
      return { pass: res.status === 401, got: String(res.status) };
    },
  },
  {
    id: 'jwt-forged',
    title: 'A made-up session token is refused',
    why: 'Anyone can write a token saying “I am admin”; only the server’s signature makes it real.',
    request: 'GET /api/me (Bearer token for “admin”, fake signature)',
    expect: '401 Unauthorized',
    code: `${repo}/server/auth.go`,
    run: async () => {
      const res = await ask('/api/me', {
        credentials: 'omit',
        headers: { Authorization: `Bearer ${fakeToken('HS256', base64url(forgedSignature()))}` },
      });
      return { pass: res.status === 401, got: String(res.status) };
    },
  },
  {
    id: 'jwt-none',
    title: 'An unsigned token is refused',
    why: 'A well-known JWT trick sets the signing method to “none”. The server only accepts its own method.',
    request: 'GET /api/me (Bearer token with "alg": "none")',
    expect: '401 Unauthorized',
    code: `${repo}/server/auth.go`,
    run: async () => {
      const res = await ask('/api/me', {
        credentials: 'omit',
        headers: { Authorization: `Bearer ${fakeToken('none', '')}` },
      });
      return { pass: res.status === 401, got: String(res.status) };
    },
  },
];

export default liveChecks;
