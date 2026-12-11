import React from 'react';
import { Link } from 'react-router-dom';

import PageHeader from '../../Components/PageHeader/PageHeader';
import LiveChecks from '../../Components/LiveChecks/LiveChecks';

export default function Checks() {
  return (
    <>
      <PageHeader label='live checks' title='Don’t take my word for it'>
        Type a website and my Go server checks it right now: HTTPS, its
        certificate, and the security settings browsers rely on. Checking
        stevecodeguy.com also tests this site’s own back end from your browser.
      </PageHeader>

      <section className='section'>
        <div className='container'>
          <LiveChecks />
          <p className='check-note'>
            The last three back-end checks try to fool the{' '}
            <Link className='text-link' to='/sign-in'>Sign in with GitHub demo</Link>{' '}
            with fake session tokens.
          </p>
          <p className='check-note'>
            The checker only reads public pages, the same way a browser does. It
            never contacts private addresses, and it is limited to a few checks
            per visitor. The back-end checks are harmless too: the refused
            requests are turned away before anything is saved.
          </p>
        </div>
      </section>
    </>
  );
}
