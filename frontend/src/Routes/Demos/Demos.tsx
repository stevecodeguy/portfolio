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
      <PageHeader label='try it' title='Demos'>
        Three demos and a few games.
      </PageHeader>

      <DemoBar />

      <section className='section section--soft' id='checks'>
        <div className='container'>
          <span className='label'>demo 1 of 3</span>
          <h2>Check any website</h2>
          <p className='lead'>
            Type in a website. The Go server checks its HTTPS, certificate and
            security settings. If you check stevecodeguy.com, it tests this
            site’s back end too.
          </p>
          <LiveChecks />
          <p className='check-note'>
            It only reads public pages. There’s a limit on how many checks you
            can run.
          </p>
          <NextDemo to='/demos#equipment' title='Paving equipment check-out' />
        </div>
      </section>

      <section className='section' id='equipment'>
        <div className='container'>
          <span className='label'>demo 2 of 3</span>
          <h2>Paving equipment check-out</h2>
          <p className='lead'>
            Check equipment out or return it. The SQL that ran shows below the
            list.
          </p>
          <EquipmentDemo onLoaded={jumpAgain} />
          <p className='check-note'>
            The equipment and crews are made up. Everyone shares the same list,
            and it resets every hour.
          </p>
          <NextDemo to='/demos#oauth' title='Sign in with GitHub' />
        </div>
      </section>

      <section className='section section--soft' id='oauth'>
        <div className='container'>
          <span className='label'>demo 3 of 3</span>
          <h2>Sign in with GitHub</h2>
          <p className='lead'>
            Sign in and see what’s in your session token.
          </p>
          <Link to='/sign-in' className='btn btn--solid'>Try the sign-in</Link>
        </div>
      </section>

      <section className='section' id='games'>
        <div className='container'>
          <span className='label'>just for fun</span>
          <h2>Games</h2>
          <p className='lead'>Small browser games and their code.</p>
          <GameList />
        </div>
      </section>

      <NextStep title='How this site is built' to='/case-study' label='Read the case study' />
    </>
  );
}
