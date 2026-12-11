import React from 'react';
import { render, fireEvent, wait } from '@testing-library/react';

import LiveChecks from './LiveChecks';

// A pretend server, so the checks can run without a network. It answers
// the way the real site should, unless told to break something.
const VERSION = 'a'.repeat(40);

function fakeServer(broken = {}) {
  return jest.fn(async (path, options = {}) => {
    const method = options.method || 'GET';
    const reply = (status, { json, text, headers = {} } = {}) => ({
      status,
      json: async () => json,
      text: async () => text,
      headers: { get: (name) => headers[name.toLowerCase()] || null },
    });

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
    if (path.startsWith('/api/')) return reply(404);

    const headers = { 'content-type': 'text/html; charset=utf-8' };
    if (!broken.noHeaders) {
      headers['strict-transport-security'] = 'max-age=31536000';
      headers['x-content-type-options'] = 'nosniff';
      headers['x-frame-options'] = 'DENY';
      headers['referrer-policy'] = 'strict-origin-when-cross-origin';
    }
    return reply(200, { headers });
  });
}

function badgeOf(container, id) {
  return container.querySelector(`[data-check="${id}"] .check-badge`).textContent;
}

afterEach(() => {
  delete global.fetch;
});

test('nothing runs until the button is pressed', () => {
  global.fetch = fakeServer();
  render(<LiveChecks />);
  expect(global.fetch).not.toHaveBeenCalled();
});

test('a healthy server passes every check (HTTPS is skipped on localhost)', async () => {
  global.fetch = fakeServer();
  const { container, getByText } = render(<LiveChecks />);
  fireEvent.click(getByText('Run all checks'));
  await wait(() => expect(getByText(/8 passed, 0 failed, 1 skipped/)).toBeInTheDocument());
  expect(badgeOf(container, 'https')).toBe('SKIP');
});

test('the forged-signature check really sends a 64-character signature', async () => {
  global.fetch = fakeServer();
  const { getByText } = render(<LiveChecks />);
  fireEvent.click(getByText('Run all checks'));
  await wait(() => expect(getByText(/passed/)).toBeInTheDocument());
  const forged = global.fetch.mock.calls.find(
    ([, options]) => options && options.headers && options.headers['X-Webhook-Signature'],
  );
  expect(forged[1].headers['X-Webhook-Signature']).toMatch(/^[0-9a-f]{64}$/);
});

test('a webhook that lets anyone in fails both signature checks', async () => {
  global.fetch = fakeServer({ acceptsAnyone: true });
  const { container, getByText } = render(<LiveChecks />);
  fireEvent.click(getByText('Run all checks'));
  await wait(() => expect(getByText(/2 failed/)).toBeInTheDocument());
  expect(badgeOf(container, 'unsigned')).toBe('FAIL');
  expect(badgeOf(container, 'forged')).toBe('FAIL');
});

test('missing security headers and mismatched releases are caught', async () => {
  global.fetch = fakeServer({ noHeaders: true, oldWeb: true });
  const { container, getByText } = render(<LiveChecks />);
  fireEvent.click(getByText('Run all checks'));
  await wait(() => expect(getByText(/2 failed/)).toBeInTheDocument());
  expect(badgeOf(container, 'headers')).toBe('FAIL');
  expect(badgeOf(container, 'same-release')).toBe('FAIL');
  expect(container.querySelector('[data-check="headers"]')).toHaveTextContent(
    'missing: strict-transport-security',
  );
});

test('a network error shows as a failure instead of breaking the page', async () => {
  global.fetch = jest.fn(async () => {
    throw new Error('offline');
  });
  const { container, getByText } = render(<LiveChecks />);
  fireEvent.click(getByText('Run all checks'));
  await wait(() => expect(getByText(/8 failed/)).toBeInTheDocument());
  expect(container.querySelector('[data-check="up"]')).toHaveTextContent('error: offline');
});
