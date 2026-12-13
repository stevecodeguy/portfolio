import { MemoryRouter } from 'react-router';
import { render, fireEvent, waitFor } from '@testing-library/react';

import type { ScanReport } from '../../api';
import { find, type FetchOptions } from '../../test-helpers';
import LiveChecks, { siteName, isThisSite } from './LiveChecks';

// A pretend server, so the checks can run without a network. It answers
// the way the real site should, unless told to break something.
const VERSION = 'a'.repeat(40);

const scanReply: ScanReport = {
  target: 'example.com',
  ms: 120,
  checks: [
    { id: 'reachable', title: 'The site answers over HTTPS', why: '', expect: '', got: '200', state: 'pass' },
    { id: 'hsts', title: 'Browsers are told to always use HTTPS', why: '', expect: '', got: 'missing', state: 'fail' },
  ],
};

type Broken = { scanRefuses?: boolean; oldWeb?: boolean; acceptsAnyone?: boolean; acceptsAnyToken?: boolean };
type Reply = { json?: unknown; text?: string; headers?: Record<string, string> };

// Puts the pretend server in place of fetch, and returns it.
function fakeServer(broken: Broken = {}) {
  const server = vi.fn(async (path: string, options: FetchOptions = {}) => {
    const method = options.method || 'GET';
    const reply = (status: number, { json, text, headers = {} }: Reply = {}) => ({
      status,
      json: async () => json,
      text: async () => text,
      headers: { get: (name: string) => headers[name.toLowerCase()] || null },
    });

    if (path.startsWith('/api/scan')) {
      if (broken.scanRefuses) return reply(400, { json: { error: 'that is a private or reserved address' } });
      return reply(200, { json: scanReply });
    }
    if (path === '/api/health') {
      return reply(200, { json: { status: 'ok', version: VERSION } });
    }
    if (path === '/version.txt') {
      return reply(200, { text: broken.oldWeb ? 'b'.repeat(40) : `${VERSION}\n` });
    }
    if (path === '/hooks/mail') {
      if (method !== 'POST') return reply(405);
      return reply(broken.acceptsAnyone ? 200 : 401);
    }
    if (path === '/api/me') {
      const auth = (options.headers && options.headers.Authorization) || '';
      return reply(broken.acceptsAnyToken && auth ? 200 : 401);
    }
    if (path.startsWith('/api/')) return reply(404);
    return reply(200, { headers: { 'content-type': 'text/html; charset=utf-8' } });
  });
  vi.stubGlobal('fetch', server);
  return server;
}

function renderChecks(address = '/website-check') {
  return render(
    <MemoryRouter initialEntries={[address]}>
      <LiveChecks />
    </MemoryRouter>,
  );
}

function badgeOf(container: HTMLElement, id: string) {
  return find(container, `[data-check="${id}"] .check-badge`).textContent;
}

function setSite(box: HTMLElement, value: string) {
  fireEvent.change(box, { target: { value } });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

test('site names are cleaned up before comparing', () => {
  expect(siteName(' HTTPS://www.StevecodeGuy.com:443/projects?x=1 ')).toBe('stevecodeguy.com');
  expect(siteName('example.com.')).toBe('example.com');
  expect(isThisSite('https://www.stevecodeguy.com/')).toBe(true);
  expect(isThisSite('example.com')).toBe(false);
});

test('the box starts with stevecodeguy.com', () => {
  fakeServer();
  expect(renderChecks().getByLabelText('Website to check')).toHaveValue('stevecodeguy.com');
});

test('a shared link like /website-check?url=github.com fills in that site', () => {
  fakeServer();
  expect(renderChecks('/website-check?url=github.com').getByLabelText('Website to check')).toHaveValue('github.com');
});

test('nothing runs until the button is pressed', () => {
  const server = fakeServer();
  renderChecks();
  expect(server).not.toHaveBeenCalled();
});

test('checking stevecodeguy.com runs the website checks and every back-end check', async () => {
  const server = fakeServer();
  const { container, getByText } = renderChecks();
  fireEvent.click(getByText('Run checks'));
  await waitFor(() => expect(getByText(/10 passed, 0 failed/)).toBeInTheDocument());
  expect(getByText(/1 passed, 1 failed · 120 ms/)).toBeInTheDocument();
  expect(badgeOf(container, 'hsts')).toBe('FAIL');
  expect(server).toHaveBeenCalledWith('/api/scan?url=stevecodeguy.com', { cache: 'no-store' });
});

test('another website gets only the website checks', async () => {
  const server = fakeServer();
  const { container, getByText, getByLabelText } = renderChecks();
  setSite(getByLabelText('Website to check'), 'example.com');
  fireEvent.click(getByText('Run checks'));
  await waitFor(() => expect(getByText(/1 passed, 1 failed/)).toBeInTheDocument());
  expect(container.querySelector('[data-check="up"]')).toBeNull();
  const paths = server.mock.calls.map(([path]) => path);
  expect(paths).toEqual(['/api/scan?url=example.com']);
});

test('a refused website shows the reason', async () => {
  fakeServer({ scanRefuses: true });
  const { getByText, getByLabelText } = renderChecks();
  setSite(getByLabelText('Website to check'), '10.0.0.1');
  fireEvent.click(getByText('Run checks'));
  await waitFor(() => expect(getByText(/Not checked: that is a private or reserved address/)).toBeInTheDocument());
});

test('the forged-signature check really sends a 64-character signature', async () => {
  const server = fakeServer();
  const { getByText } = renderChecks();
  fireEvent.click(getByText('Run checks'));
  await waitFor(() => expect(getByText(/10 passed/)).toBeInTheDocument());
  const signatures = server.mock.calls.flatMap(([, options]) => options?.headers?.['X-Webhook-Signature'] ?? []);
  expect(signatures).toEqual([expect.stringMatching(/^[0-9a-f]{64}$/)]);
});

test('a webhook that lets anyone in fails both signature checks', async () => {
  fakeServer({ acceptsAnyone: true });
  const { container, getByText } = renderChecks();
  fireEvent.click(getByText('Run checks'));
  await waitFor(() => expect(getByText(/8 passed, 2 failed/)).toBeInTheDocument());
  expect(badgeOf(container, 'unsigned')).toBe('FAIL');
  expect(badgeOf(container, 'forged')).toBe('FAIL');
});

test('a server that trusts any session token fails both token checks', async () => {
  fakeServer({ acceptsAnyToken: true });
  const { container, getByText } = renderChecks();
  fireEvent.click(getByText('Run checks'));
  await waitFor(() => expect(getByText(/8 passed, 2 failed/)).toBeInTheDocument());
  expect(badgeOf(container, 'jwt-forged')).toBe('FAIL');
  expect(badgeOf(container, 'jwt-none')).toBe('FAIL');
  expect(badgeOf(container, 'me-anon')).toBe('PASS');
});

test('the made-up tokens claim to be admin and carry no real signature', async () => {
  const server = fakeServer();
  const { getByText } = renderChecks();
  fireEvent.click(getByText('Run checks'));
  await waitFor(() => expect(getByText(/10 passed/)).toBeInTheDocument());
  const decode = (part = '') => JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
  const tokens = server.mock.calls
    .flatMap(([, options]) => options?.headers?.Authorization ?? [])
    .map((h) => {
      const [header, claims, signature] = h.replace('Bearer ', '').split('.');
      return { alg: decode(header).alg, login: decode(claims).login, signature };
    });
  expect(tokens).toEqual([
    { alg: 'HS256', login: 'admin', signature: expect.stringMatching(/./) },
    { alg: 'none', login: 'admin', signature: '' },
  ]);
});

test('mismatched front-end and back-end versions are caught', async () => {
  fakeServer({ oldWeb: true });
  const { container, getByText } = renderChecks();
  fireEvent.click(getByText('Run checks'));
  await waitFor(() => expect(getByText(/9 passed, 1 failed/)).toBeInTheDocument());
  expect(badgeOf(container, 'same-release')).toBe('FAIL');
});

test('no network shows failures instead of breaking the page', async () => {
  vi.stubGlobal('fetch', async () => {
    throw new Error('offline');
  });
  const { container, getByText } = renderChecks();
  fireEvent.click(getByText('Run checks'));
  await waitFor(() => expect(getByText(/0 passed, 10 failed/)).toBeInTheDocument());
  expect(getByText(/could not reach the checker \(offline\)/)).toBeInTheDocument();
  expect(container.querySelector('[data-check="up"]')).toHaveTextContent('error: offline');
});
