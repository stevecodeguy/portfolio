import React from 'react';
import { Link } from 'react-router-dom';

import { site } from '../../data/projects';
import PageHeader from '../../Components/PageHeader/PageHeader';
import EquipmentDemo from '../../Components/EquipmentDemo/EquipmentDemo';
import LiveChecks from '../../Components/LiveChecks/LiveChecks';
import GameList from '../../Components/GameList/GameList';
import TagList from '../../Components/TagList/TagList';

// The equipment list appears a moment after the page opens and pushes the
// sections below it down. If the address points at one of them, go there again.
function jumpAgain() {
  const section = document.getElementById(window.location.hash.slice(1));
  if (section) section.scrollIntoView();
}

// Each section has an id, so links like /demos#site open the page at that
// section (see ScrollToPlace in App.js).
export default function Demos() {
  return (
    <>
      <PageHeader label='demos' title='Don’t take my word for it'>
        Things you can try right now, and how the site and server behind them
        were built.
        <nav className='jump-links' aria-label='On this page'>
          <Link to='/demos#equipment'>Equipment database</Link>
          <Link to='/demos#checks'>Check a website</Link>
          <Link to='/demos#oauth'>Sign in with GitHub</Link>
          <Link to='/demos#site'>How this site is built</Link>
          <Link to='/demos#games'>Games</Link>
        </nav>
      </PageHeader>

      <section className='section section--soft' id='equipment'>
        <div className='container'>
          <span className='label'>demo</span>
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
        </div>
      </section>

      <section className='section' id='checks'>
        <div className='container'>
          <span className='label'>demo</span>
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
        </div>
      </section>

      <section className='section section--soft' id='oauth'>
        <div className='container'>
          <span className='label'>demo</span>
          <h2>Sign in with GitHub</h2>
          <p className='lead'>
            A working OAuth 2.0 sign-in with a signed session token (JWT). Sign
            in, see what your token says, and read each step in plain words.
          </p>
          <Link to='/sign-in' className='btn btn--solid'>Try the sign-in</Link>
        </div>
      </section>

      <section className='section' id='site'>
        <div className='container'>
          <span className='label'>case study</span>
          <h2>{site.name}</h2>
          <p className='lead'>{site.summary}</p>
          <ul className='check-list'>
            {site.highlights.map((h) => <li key={h}>{h}</li>)}
          </ul>
          <TagList tags={site.tags} />
          <div className='btn-row'>
            {site.links.map((link, i) => (
              <a
                key={link.url}
                href={link.url}
                className={i === 0 ? 'btn btn--solid' : 'btn btn--ghost'}
              >
                {link.label}
              </a>
            ))}
          </div>

          <h3 className='case-study-title'>How it was built</h3>
          <div className='case-study'>
            {site.caseStudy.map((part) => (
              <article key={part.heading}>
                <h4>{part.heading}</h4>
                <p>{part.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className='section section--soft' id='games'>
        <div className='container'>
          <span className='label'>games</span>
          <h2>Just for fun</h2>
          <p className='lead'>Small browser games I build to try out ideas.</p>
          <GameList />
        </div>
      </section>
    </>
  );
}
