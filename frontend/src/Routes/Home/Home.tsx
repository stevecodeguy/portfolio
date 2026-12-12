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
              <Link to='/contact' className='btn btn--ghost'>Get in touch</Link>
            </div>
          </div>

          <div className='terminal fade-up' aria-label='How this site is deployed'>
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

      <section className='section section--soft'>
        <div className='container'>
          <span className='label'>what i bring</span>
          <h2>What I can do for your team</h2>
          <p className='lead'>
            Each point links to real code you can read, not just a claim.
            Or <Link to='/demos#checks' className='text-link'>run the checks</Link> and
            test the server yourself.
          </p>
          <Capabilities />
        </div>
      </section>

      <section className='section section--dark'>
        <div className='container featured-grid'>
          <div>
            <span className='label'>featured project</span>
            <h2>{site.name}</h2>
            <p className='lead'>{site.summary}</p>
            <div className='btn-row'>
              <Link to='/demos#site' className='btn btn--solid'>Read the case study</Link>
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
            <a href={`mailto:${contact.email}`} className='btn btn--solid'>Email me</a>
          </div>
        </div>
      </section>
    </>
  );
}
