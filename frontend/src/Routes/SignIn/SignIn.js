import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';

import PageHeader from '../../Components/PageHeader/PageHeader';

const AUTH_CODE = 'https://github.com/stevecodeguy/portfolio/blob/master/server/auth.go';

// Messages for /sign-in?error=... (set by the Go server's callback).
const errors = {
  'not-set-up': 'Sign-in isn’t switched on yet.',
  cancelled: 'You cancelled on GitHub, so nothing happened.',
  expired: 'That sign-in took too long or was started somewhere else. Please try again.',
  'bad-state': 'That sign-in link didn’t match the one this browser started, so it was refused.',
  'no-code': 'GitHub didn’t send a sign-in code. Please try again.',
  'github-refused': 'GitHub didn’t accept the sign-in. Please try again.',
};

// The steps, shown on the page. Each matches a part of server/auth.go.
const steps = [
  ['You click “Sign in with GitHub”.',
    'The server makes two random secrets: a “state” and a PKCE verifier (PKCE: Proof Key for Code Exchange). It keeps them in a short-lived cookie and sends you to GitHub with the state and a hash of the verifier.'],
  ['You say yes on github.com.',
    'You type your password on GitHub, never here. This site only asks for your public profile.'],
  ['GitHub sends you back with a one-time code.',
    'The server first checks the state matches your cookie. That stops another site from slipping you a sign-in it started (CSRF: cross-site request forgery).'],
  ['The server swaps the code for a GitHub token.',
    'It sends its secret app key and the PKCE verifier. Someone who steals the code on the way can’t use it without the verifier.'],
  ['It asks GitHub who you are, then forgets the token.',
    'Your GitHub profile isn’t saved, not in a database and not in a log.'],
  ['You get a JWT session for one hour.',
    'A JWT (JSON Web Token) is a small note saying who you are and until when, signed by the server. Change one letter and the signature no longer matches. It sits in a cookie your browser sends back, but page scripts can’t read it.'],
];

async function getJSON(path) {
  const res = await fetch(path, { cache: 'no-store' });
  return { status: res.status, body: await res.json() };
}

export default function SignIn() {
  const errorCode = new URLSearchParams(useLocation().search).get('error');
  const [state, setState] = useState({ loading: true });

  async function load() {
    try {
      const [status, me] = await Promise.all([getJSON('/api/auth/status'), getJSON('/api/me')]);
      setState({ enabled: status.body.enabled, user: me.status === 200 ? me.body : null });
    } catch (err) {
      setState({ failed: true });
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function signOut() {
    await fetch('/auth/logout', { method: 'POST' });
    load();
  }

  return (
    <>
      <PageHeader label='oauth demo' title='Sign in with GitHub'>
        A working OAuth 2.0 sign-in (the standard behind “Sign in with
        Google/GitHub/Microsoft”) with a JWT session, written with Go’s
        standard library and no sign-in packages.
      </PageHeader>

      <section className='section'>
        <div className='container sign-in'>
          <div className='sign-in-box'>
            {errorCode && errors[errorCode] && !state.user && (
              <p className='sign-in-error' role='alert'>{errors[errorCode]}</p>
            )}

            {state.loading && <p>Checking whether you’re signed in…</p>}

            {state.failed && <p>The server didn’t answer. Please try again in a moment.</p>}

            {!state.loading && !state.failed && !state.user && (
              <>
                <h2>You’re not signed in</h2>
                {state.enabled ? (
                  <>
                    <p>
                      Try it: GitHub will ask whether to share your public
                      profile with this site. You can remove the permission
                      later at github.com → Settings → Applications.
                    </p>
                    <a className='btn btn--solid' href='/auth/github/login'>Sign in with GitHub</a>
                  </>
                ) : (
                  <p>Sign-in isn’t switched on yet. The steps below show how it works.</p>
                )}
              </>
            )}

            {state.user && (
              <>
                <div className='sign-in-user'>
                  {state.user.avatar && (
                    <img src={`${state.user.avatar}${state.user.avatar.includes('?') ? '&' : '?'}s=96`} alt='' width='48' height='48' />
                  )}
                  <div>
                    <h2>Signed in as @{state.user.login}</h2>
                    <p>Session ends at {new Date(state.user.exp * 1000).toLocaleTimeString()}.</p>
                  </div>
                </div>
                <p>This is what your session token says. The server checked its signature just now:</p>
                <pre className='sign-in-claims'>{JSON.stringify(state.user, null, 2)}</pre>
                <button type='button' className='btn btn--ghost' onClick={signOut}>Sign out</button>
              </>
            )}
          </div>

          <div>
            <h2>How it works</h2>
            <ol className='sign-in-steps'>
              {steps.map(([title, detail]) => (
                <li key={title}>
                  <strong>{title}</strong>
                  <span>{detail}</span>
                </li>
              ))}
            </ol>
            <p className='btn-row'>
              <a className='text-link' href={AUTH_CODE}>Read the code</a>
              <Link className='text-link' to='/demos#checks'>Try to fool it with fake tokens</Link>
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
