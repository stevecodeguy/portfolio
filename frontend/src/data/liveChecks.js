// The checks on the "Live checks" page. Each one sends a real request from
// the visitor's browser to this site's live server and compares the reply
// with what should happen.
//
// Every check has:
//   title    what it proves, in plain words
//   why      one sentence on why it matters
//   request  the request it sends, shown on the page
//   expect   what a correct reply looks like
//   code     link to the code or setting that makes it true
//   run      async function; returns { pass, got } (or { skip, got })
//
// Only fetch features that work everywhere are used (status, json, text,
// headers.get), so the tests can stand in a fake fetch.

const repo = 'https://github.com/stevecodeguy/portfolio/blob/master';

// fetch, but never from the browser's cache: always ask the server.
function ask(path, options = {}) {
  return fetch(path, { cache: 'no-store', ...options });
}

function shortVersion(v) {
  return /^[0-9a-f]{40}$/.test(v) ? v.slice(0, 7) : v;
}

// A signature that looks real (64 hex characters) but is not. It is meant
// to be fake, so plain Math.random is fine here.
function forgedSignature() {
  let hex = '';
  while (hex.length < 64) hex += Math.floor(Math.random() * 16).toString(16);
  return hex;
}

const liveChecks = [
  {
    id: 'up',
    title: 'The back end is running',
    why: 'The Go server answers a health check, the same way monitoring tools would ask.',
    request: 'GET /api/health',
    expect: '200, status "ok"',
    code: `${repo}/server/main.go`,
    run: async () => {
      const res = await ask('/api/health');
      const body = await res.json();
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
      const api = (await (await ask('/api/health')).json()).version;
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
    why: 'Opening or refreshing a link like /project/pizza loads the site instead of an error.',
    request: 'GET /project/pizza',
    expect: '200, a web page',
    code: `${repo}/deploy/Caddyfile`,
    run: async () => {
      const res = await ask('/project/pizza');
      const type = res.headers.get('content-type') || '';
      return {
        pass: res.status === 200 && type.includes('text/html'),
        got: `${res.status}, ${type.split(';')[0] || 'no type'}`,
      };
    },
  },
  {
    id: 'headers',
    title: 'Security headers are set',
    why: 'They tell browsers to always use HTTPS, never guess file types, and never show the site inside another site.',
    request: 'GET /',
    expect: 'all 4 headers present',
    code: `${repo}/deploy/Caddyfile`,
    run: async () => {
      const res = await ask('/');
      const wanted = [
        'strict-transport-security',
        'x-content-type-options',
        'x-frame-options',
        'referrer-policy',
      ];
      const missing = wanted.filter((h) => !res.headers.get(h));
      return {
        pass: missing.length === 0,
        got: missing.length === 0 ? 'all 4 present' : `missing: ${missing.join(', ')}`,
      };
    },
  },
  {
    id: 'https',
    title: 'This page came over HTTPS',
    why: 'Everything between your browser and the server is encrypted, with a certificate that renews itself.',
    request: '(reads this page’s address)',
    expect: 'https',
    code: `${repo}/deploy/Caddyfile`,
    run: async () => {
      const { protocol, hostname } = window.location;
      if (['localhost', '127.0.0.1', '[::1]'].includes(hostname)) {
        return { skip: true, got: 'local preview, no HTTPS here' };
      }
      return { pass: protocol === 'https:', got: protocol.replace(':', '') };
    },
  },
];

export default liveChecks;
