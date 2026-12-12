import { Link, Navigate, useLocation } from 'react-router';

import PageHeader from '../../Components/PageHeader/PageHeader';
import DemoBar from '../../Components/DemoBar/DemoBar';
import EquipmentDemo from '../../Components/EquipmentDemo/EquipmentDemo';
import LiveChecks from '../../Components/LiveChecks/LiveChecks';
import GameList from '../../Components/GameList/GameList';
import NextStep from '../../Components/NextStep/NextStep';

// The equipment list appears a moment after the page opens and pushes the
// sections below it down. If the address points at one of them, go there again.
function jumpAgain() {
  const section = document.getElementById(window.location.hash.slice(1));
  if (section) section.scrollIntoView();
}

// At the end of a demo: a big link to the next one, further down the page.
function NextDemo({ to, title }: { to: string; title: string }) {
  return (
    <Link to={to} className='next-demo'>
      <span>Next demo</span>
      <b>{title}</b>
      <i aria-hidden='true'>↓</i>
    </Link>
  );
}

// Each section has an id, so links like /demos#checks open the page at that
// section (see ScrollToPlace in App.tsx).
export default function Demos() {
  // The case study used to be a section here. Old links to it still work.
  if (useLocation().hash === '#site') return <Navigate replace to='/case-study' />;

  return (
    <>
      <PageHeader label='demos' title='Don’t take my word for it'>
        Three demos you can try right now, and a few games. Each links to the
        code behind it.
      </PageHeader>

      <DemoBar />

      <section className='section section--soft' id='checks'>
        <div className='container'>
          <span className='label'>demo 1 of 3</span>
          <h2>Check any website</h2>
          <p className='lead'>
            Type a website and my Go server checks it right now: HTTPS, its
            certificate, and the security settings browsers rely on. Checking
            stevecodeguy.com also tests this site’s own back end from your browser.
          </p>
          <LiveChecks />
          <p className='check-note'>
            The checker only reads public pages, the same way a browser does. It
            never contacts private addresses, and it is limited to a few checks
            per visitor. The back-end checks are harmless too: the refused
            requests are turned away before anything is saved.
          </p>
          <NextDemo to='/demos#equipment' title='Paving equipment check-out' />
        </div>
      </section>

      <section className='section' id='equipment'>
        <div className='container'>
          <span className='label'>demo 2 of 3</span>
          <h2>Paving equipment check-out</h2>
          <p className='lead'>
            A small check-out board for a made-up paving yard. Check something
            out or bring it back, and the SQL that PostgreSQL ran appears below
            the list.
          </p>
          <EquipmentDemo onLoaded={jumpAgain} />
          <p className='check-note'>
            All equipment and crews are made up. Everyone visiting shares the
            same list, and it goes back to the start every hour. If two people
            check out the same machine at once, the database lets only one have it.
          </p>
          <NextDemo to='/demos#oauth' title='Sign in with GitHub' />
        </div>
      </section>

      <section className='section section--soft' id='oauth'>
        <div className='container'>
          <span className='label'>demo 3 of 3</span>
          <h2>Sign in with GitHub</h2>
          <p className='lead'>
            A working OAuth 2.0 sign-in with a signed session token (JWT). Sign
            in, see what your token says, and read each step in plain words.
          </p>
          <Link to='/sign-in' className='btn btn--solid'>Try the sign-in</Link>
        </div>
      </section>

      <section className='section' id='games'>
        <div className='container'>
          <span className='label'>games</span>
          <h2>Just for fun</h2>
          <p className='lead'>Small browser games I build to try out ideas.</p>
          <GameList />
        </div>
      </section>

      <NextStep
        title='How this site is built'
        text='What I built, what I chose to buy instead, how it ships, and how it’s kept safe.'
        to='/case-study'
        label='Read the case study'
      />
    </>
  );
}
