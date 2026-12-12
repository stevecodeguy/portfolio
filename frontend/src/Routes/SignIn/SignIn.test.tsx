import { MemoryRouter } from 'react-router';
import { render, fireEvent } from '@testing-library/react';

import type { Session } from '../../api';
import { find, type FetchOptions } from '../../test-helpers';
import SignIn from './SignIn';

// A pretend Go server. "user" is who is signed in (null for nobody).
function fakeServer({ enabled = true, user = null }: { enabled?: boolean; user?: Session | null } = {}) {
  let current = user;
  return vi.fn(async (path: string, options: FetchOptions = {}) => {
    const reply = (status: number, json: unknown) => ({ status, json: async () => json });
    if (path === '/api/auth/status') return reply(200, { enabled });
    if (path === '/api/me') return current ? reply(200, current) : reply(401, { error: 'not signed in' });
    if (path === '/auth/logout' && options.method === 'POST') {
      current = null;
      return reply(204, null);
    }
    return reply(404, {});
  });
}

const octocat: Session = {
  iss: 'https://stevecodeguy.com', sub: 'github:42', login: 'octocat',
  avatar: 'https://avatars.githubusercontent.com/u/42?v=4', iat: 1700000000, exp: 1700003600,
};

function renderAt(address = '/sign-in') {
  return render(
    <MemoryRouter initialEntries={[address]}>
      <SignIn />
    </MemoryRouter>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

test('signed out: offers the GitHub button, which goes to the Go server', async () => {
  vi.stubGlobal('fetch', fakeServer());
  const { findByText } = renderAt();
  const button = await findByText('Sign in with GitHub', { selector: 'a' });
  expect(button.getAttribute('href')).toBe('/auth/github/login');
});

test('switched off: says so instead of showing a broken button', async () => {
  vi.stubGlobal('fetch', fakeServer({ enabled: false }));
  const { findByText, queryByText } = renderAt();
  await findByText(/isn’t switched on yet/);
  expect(queryByText('Sign in with GitHub', { selector: 'a' })).toBeNull();
});

test('signed in: shows who, and the token the server checked', async () => {
  vi.stubGlobal('fetch', fakeServer({ user: octocat }));
  const { findByText, container } = renderAt();
  await findByText('Signed in as @octocat');
  expect(find(container, '.sign-in-claims').textContent).toContain('"sub": "github:42"');
  expect(find(container, '.sign-in-user img')).toHaveAttribute(
    'src',
    'https://avatars.githubusercontent.com/u/42?v=4&s=96',
  );
});

test('sign out asks the server, then shows the signed-out view', async () => {
  const server = fakeServer({ user: octocat });
  vi.stubGlobal('fetch', server);
  const { findByText, getByText } = renderAt();
  await findByText('Signed in as @octocat');
  fireEvent.click(getByText('Sign out'));
  await findByText('You’re not signed in');
  expect(server).toHaveBeenCalledWith('/auth/logout', { method: 'POST' });
});

test('errors from the server are explained in plain words', async () => {
  vi.stubGlobal('fetch', fakeServer());
  const { findByRole } = renderAt('/sign-in?error=bad-state');
  expect((await findByRole('alert')).textContent).toMatch(/didn’t match/);
});

test('no answer from the server does not break the page', async () => {
  vi.stubGlobal('fetch', async () => {
    throw new Error('offline');
  });
  const { findByText } = renderAt();
  await findByText(/didn’t answer/);
});
