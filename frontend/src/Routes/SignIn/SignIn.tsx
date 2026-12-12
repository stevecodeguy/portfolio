import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';

import type { AuthStatus, Session } from '../../api';
import NextStep from '../../Components/NextStep/NextStep';
import PageHeader from '../../Components/PageHeader/PageHeader';

const AUTH_CODE = 'https://github.com/stevecodeguy/portfolio/blob/master/server/auth.go';

// Messages for /sign-in?error=... (set by the Go server's callback).
const errors: Record<string, string> = {
  'not-set-up': 'Sign-in isn’t switched on yet.',
  cancelled: 'You cancelled on GitHub, so nothing happened.',
  expired: 'That sign-in took too long or was started somewhere else. Please try again.',
  'bad-state': 'That sign-in link didn’t match the one this browser started, so it was refused.',
  'no-code': 'GitHub didn’t send a sign-in code. Please try again.',
  'github-refused': 'GitHub didn’t accept the sign-in. Please try again.',
};

// The steps, shown on the page. Each matches a part of server/auth.go.
const steps: [title: string, detail: string][] = [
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

// What the page knows so far. "user" is null when nobody is signed in.
type State =
  | { step: 'loading' }
  | { step: 'failed' }
  | { step: 'ready'; enabled: boolean; user: Session | null };

async function load(): Promise<State> {
  try {
    const [status, me] = await Promise.all([
      fetch('/api/auth/status', { cache: 'no-store' }),
      fetch('/api/me', { cache: 'no-store' }),
    ]);
    const { enabled } = (await status.json()) as AuthStatus;
    // Anything but 200 means nobody is signed in.
    const user = me.status === 200 ? ((await me.json()) as Session) : null;
    return { step: 'ready', enabled, user };
  } catch {
    return { step: 'failed' };
  }
}

export default function SignIn() {
  const errorCode = new URLSearchParams(useLocation().search).get('error');
  const [state, setState] = useState<State>({ step: 'loading' });
  const user = state.step === 'ready' ? state.user : null;

  useEffect(() => {
    load().then(setState);
  }, []);

  async function signOut() {
    await fetch('/auth/logout', { method: 'POST' });
    setState(await load());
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
            {errorCode && errors[errorCode] && !user && (
              <p className='sign-in-error' role='alert'>{errors[errorCode]}</p>
            )}

            {state.step === 'loading' && <p>Checking whether you’re signed in…</p>}

            {state.step === 'failed' && <p>The server didn’t answer. Please try again in a moment.</p>}

            {state.step === 'ready' && !user && (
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

            {user && (
              <>
                <div className='sign-in-user'>
                  {user.avatar && (
                    <img src={`${user.avatar}${user.avatar.includes('?') ? '&' : '?'}s=96`} alt='' width='48' height='48' />
                  )}
                  <div>
                    <h2>Signed in as @{user.login}</h2>
                    <p>Session ends at {new Date(user.exp * 1000).toLocaleTimeString()}.</p>
                  </div>
                </div>
                <p>This is what your session token says. The server checked its signature just now:</p>
                <pre className='sign-in-claims'>{JSON.stringify(user, null, 2)}</pre>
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
              <Link className='text-link' to='/demos'>Back to all demos</Link>
            </p>
          </div>
        </div>
      </section>

      <NextStep
        title='Try to fool it'
        text='Send the server made-up session tokens from your browser, and watch it refuse them.'
        to='/demos#checks'
        label='Run the checks'
      />
    </>
  );
}
