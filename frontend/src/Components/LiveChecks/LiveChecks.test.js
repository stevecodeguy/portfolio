import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { render, fireEvent, wait } from '@testing-library/react';

import LiveChecks, { siteName, isThisSite } from './LiveChecks';

// A pretend server, so the checks can run without a network. It answers
// the way the real site should, unless told to break something.
const VERSION = 'a'.repeat(40);

const scanReply = {
  target: 'example.com',
  ms: 120,
  checks: [
    { id: 'reachable', title: 'The site answers over HTTPS', why: '', expect: '', got: '200', state: 'pass' },
    { id: 'hsts', title: 'Browsers are told to always use HTTPS', why: '', expect: '', got: 'missing', state: 'fail' },
  ],
};

function fakeServer(broken = {}) {
  return jest.fn(async (path, options = {}) => {
    const method = options.method || 'GET';
    const reply = (status, { json, text, headers = {} } = {}) => ({
      status,
      json: async () => json,
      text: async () => text,
      headers: { get: (name) => headers[name.toLowerCase()] || null },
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
}

function renderChecks(address = '/checks') {
  return render(
    <MemoryRouter initialEntries={[address]}>
      <LiveChecks />
    </MemoryRouter>,
  );
}

function badgeOf(container, id) {
  return container.querySelector(`[data-check="${id}"] .check-badge`).textContent;
}

function setSite(getByLabelText, value) {
  fireEvent.change(getByLabelText('Website to check'), { target: { value } });
}

afterEach(() => {
  delete global.fetch;
});

test('site names are cleaned up before comparing', () => {
  expect(siteName(' HTTPS://www.StevecodeGuy.com:443/projects?x=1 ')).toBe('stevecodeguy.com');
  expect(siteName('example.com.')).toBe('example.com');
  expect(isThisSite('https://www.stevecodeguy.com/')).toBe(true);
  expect(isThisSite('example.com')).toBe(false);
});

test('the box starts with stevecodeguy.com', () => {
  global.fetch = fakeServer();
  expect(renderChecks().getByLabelText('Website to check').value).toBe('stevecodeguy.com');
});

test('a shared link like /checks?url=github.com fills in that site', () => {
  global.fetch = fakeServer();
  expect(renderChecks('/checks?url=github.com').getByLabelText('Website to check').value).toBe('github.com');
});

test('nothing runs until the button is pressed', () => {
  global.fetch = fakeServer();
  renderChecks();
  expect(global.fetch).not.toHaveBeenCalled();
});

test('checking stevecodeguy.com runs the website checks and every back-end check', async () => {
  global.fetch = fakeServer();
  const { container, getByText } = renderChecks();
  fireEvent.click(getByText('Run checks'));
  await wait(() => expect(getByText(/10 passed, 0 failed/)).toBeInTheDocument());
  expect(getByText(/1 passed, 1 failed · 120 ms/)).toBeInTheDocument();
  expect(badgeOf(container, 'hsts')).toBe('FAIL');
  expect(global.fetch).toHaveBeenCalledWith('/api/scan?url=stevecodeguy.com', { cache: 'no-store' });
});

test('another website gets only the website checks', async () => {
  global.fetch = fakeServer();
  const { container, getByText, getByLabelText } = renderChecks();
  setSite(getByLabelText, 'example.com');
  fireEvent.click(getByText('Run checks'));
  await wait(() => expect(getByText(/1 passed, 1 failed/)).toBeInTheDocument());
  expect(container.querySelector('[data-check="up"]')).toBeNull();
  const paths = global.fetch.mock.calls.map(([path]) => path);
  expect(paths).toEqual(['/api/scan?url=example.com']);
});

test('a refused website shows the reason', async () => {
  global.fetch = fakeServer({ scanRefuses: true });
  const { getByText, getByLabelText } = renderChecks();
  setSite(getByLabelText, '10.0.0.1');
  fireEvent.click(getByText('Run checks'));
  await wait(() => expect(getByText(/Not checked: that is a private or reserved address/)).toBeInTheDocument());
});

test('the forged-signature check really sends a 64-character signature', async () => {
  global.fetch = fakeServer();
  const { getByText } = renderChecks();
  fireEvent.click(getByText('Run checks'));
  await wait(() => expect(getByText(/10 passed/)).toBeInTheDocument());
  const forged = global.fetch.mock.calls.find(
    ([, options]) => options && options.headers && options.headers['X-Webhook-Signature'],
  );
  expect(forged[1].headers['X-Webhook-Signature']).toMatch(/^[0-9a-f]{64}$/);
});

test('a webhook that lets anyone in fails both signature checks', async () => {
  global.fetch = fakeServer({ acceptsAnyone: true });
  const { container, getByText } = renderChecks();
  fireEvent.click(getByText('Run checks'));
  await wait(() => expect(getByText(/8 passed, 2 failed/)).toBeInTheDocument());
  expect(badgeOf(container, 'unsigned')).toBe('FAIL');
  expect(badgeOf(container, 'forged')).toBe('FAIL');
});

test('a server that trusts any session token fails both token checks', async () => {
  global.fetch = fakeServer({ acceptsAnyToken: true });
  const { container, getByText } = renderChecks();
  fireEvent.click(getByText('Run checks'));
  await wait(() => expect(getByText(/8 passed, 2 failed/)).toBeInTheDocument());
  expect(badgeOf(container, 'jwt-forged')).toBe('FAIL');
  expect(badgeOf(container, 'jwt-none')).toBe('FAIL');
  expect(badgeOf(container, 'me-anon')).toBe('PASS');
});

test('the made-up tokens claim to be admin and carry no real signature', async () => {
  global.fetch = fakeServer();
  const { getByText } = renderChecks();
  fireEvent.click(getByText('Run checks'));
  await wait(() => expect(getByText(/10 passed/)).toBeInTheDocument());
  const tokens = global.fetch.mock.calls
    .map(([, options]) => options && options.headers && options.headers.Authorization)
    .filter(Boolean)
    .map((h) => h.replace('Bearer ', '').split('.'));
  expect(tokens).toHaveLength(2);
  const decode = (part) => JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
  expect(tokens.map(([h]) => decode(h).alg)).toEqual(['HS256', 'none']);
  expect(decode(tokens[0][1]).login).toBe('admin');
  expect(tokens[1][2]).toBe('');
});

test('mismatched front-end and back-end versions are caught', async () => {
  global.fetch = fakeServer({ oldWeb: true });
  const { container, getByText } = renderChecks();
  fireEvent.click(getByText('Run checks'));
  await wait(() => expect(getByText(/9 passed, 1 failed/)).toBeInTheDocument());
  expect(badgeOf(container, 'same-release')).toBe('FAIL');
});

test('no network shows failures instead of breaking the page', async () => {
  global.fetch = jest.fn(async () => {
    throw new Error('offline');
  });
  const { container, getByText } = renderChecks();
  fireEvent.click(getByText('Run checks'));
  await wait(() => expect(getByText(/0 passed, 10 failed/)).toBeInTheDocument());
  expect(getByText(/could not reach the checker \(offline\)/)).toBeInTheDocument();
  expect(container.querySelector('[data-check="up"]')).toHaveTextContent('error: offline');
});
