import React from 'react';

import PageHeader from '../../Components/PageHeader/PageHeader';
import LiveChecks from '../../Components/LiveChecks/LiveChecks';

export default function Checks() {
  return (
    <>
      <PageHeader label='live checks' title='Don’t take my word for it'>
        Press the button and your browser tests this site’s live server right
        now: the Go back end, the email webhook’s security, the web server
        settings, and the deploy. Each check links to the code that makes it
        pass.
      </PageHeader>

      <section className='section'>
        <div className='container'>
          <LiveChecks />
          <p className='check-note'>
            These requests are harmless: the refused ones are turned away before
            anything is saved. Most of these checks, and more, also run automatically
            before every deploy.
          </p>
        </div>
      </section>
    </>
  );
}
