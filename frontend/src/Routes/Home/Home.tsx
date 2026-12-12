import { useEffect } from 'react';
import { Link } from 'react-router';

import { site } from '../../data/projects';
import { contact } from '../../data/contact';
import Capabilities from '../../Components/Capabilities/Capabilities';

// The steps every change to this site goes through, shown in the
// pretend terminal at the top of the home page.
const pipeline: [step: string, meaning: string][] = [
  ['git push', 'change sent to GitHub'],
  ['test', 'Go + React tests pass'],
  ['build', 'Docker images built'],
  ['trial run', 'app started and tested'],
  ['deploy', 'server pulls new images'],
  ['verify', 'live site on new version'],
];

// The three demos, right under the introduction: trying something says more
// than reading about it.
const demos = [
  {
    to: '/demos#checks',
    tag: 'Go',
    title: 'Check any website',
    text: 'Type an address and my server tests its HTTPS, certificate and security settings.',
    action: 'Check a site',
  },
  {
    to: '/demos#equipment',
    tag: 'PostgreSQL',
    title: 'Check out a paver',
    text: 'An equipment board for a made-up paving yard. Every click shows the SQL it ran.',
    action: 'Open the board',
  },
  {
    to: '/sign-in',
    tag: 'OAuth 2.0 + JWT',
    title: 'Sign in with GitHub',
    text: 'Sign in, see what your session token says, and read each step in plain words.',
    action: 'Try the sign-in',
  },
];

export default function Home() {
  useEffect(() => {
    document.title = 'Steve Gilkes | Software Developer';
  }, []);

  return (
    <>
      <section className='hero section--dark'>
        <div className='container hero-grid'>
          <div className='fade-up'>
            <span className='label'>software developer</span>
            <h1>
              Practical software, <span className='accent'>built to last.</span>
            </h1>
            <p className='lead'>
              I build custom web apps and the systems behind them: Docker,
              databases, and GitHub pipelines that test, secure and ship every
              change. I use AI coding tools to move fast, and nothing ships
              until it’s been tested and I’ve approved it.
            </p>
            <div className='btn-row'>
              <Link to='/demos' className='btn btn--solid'>Try the demos</Link>
              <Link to='/ai-review' className='btn btn--ghost'>See the AI review</Link>
            </div>
          </div>

          <div className='terminal hero-terminal fade-up' aria-label='How this site is deployed'>
            <div className='terminal-bar' aria-hidden='true'>
              <i /><i /><i />
              <span>deploy — stevecodeguy.com</span>
            </div>
            <ol>
              {pipeline.map(([step, meaning]) => (
                <li key={step}>
                  <b>{step}</b>
                  <span>{meaning}</span>
                </li>
              ))}
              <li className='terminal-prompt' aria-hidden='true'>
                <span className='cursor' />
              </li>
            </ol>
          </div>
        </div>
      </section>

      <section className='section'>
        <div className='container'>
          <span className='label'>try it</span>
          <h2>See it working</h2>
          <div className='demo-cards'>
            {demos.map((d) => (
              <Link key={d.to} to={d.to} className='demo-card'>
                <span className='demo-card-tag'>{d.tag}</span>
                <h3>{d.title}</h3>
                <p>{d.text}</p>
                <span className='demo-card-action'>{d.action} <span aria-hidden='true'>→</span></span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className='section section--soft'>
        <div className='container'>
          <span className='label'>what i bring</span>
          <h2>What I can do for your team</h2>
          <p className='lead'>
            Each point links to something real you can open, not just a claim.
          </p>
          <Capabilities />
        </div>
      </section>

      <section className='section section--dark'>
        <div className='container featured-grid'>
          <div>
            <span className='label'>case study</span>
            <h2>How this site is built</h2>
            <p className='lead'>{site.summary}</p>
            <div className='btn-row'>
              <Link to='/case-study' className='btn btn--solid'>Read the case study</Link>
              <a href={contact.siteSource} className='btn btn--ghost'>Read the code</a>
            </div>
          </div>
          <div className='featured-card'>
            <ul className='check-list'>
              {site.highlights.map((h) => <li key={h}>{h}</li>)}
            </ul>
          </div>
        </div>
      </section>

      <section className='section'>
        <div className='container'>
          <div className='cta'>
            <div>
              <span className='label'>contact</span>
              <h2>Let’s build something useful</h2>
              <p className='lead'>Have a tool your team needs? I’d like to hear about it.</p>
            </div>
            <div className='cta-actions'>
              <div className='btn-row'>
                <a href={`mailto:${contact.email}`} className='btn btn--solid'>Email me</a>
                <Link to='/resume' className='btn btn--ghost'>Résumé</Link>
              </div>
              <span>{contact.email}</span>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
