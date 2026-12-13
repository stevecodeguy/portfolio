import { useEffect } from 'react';
import { Link } from 'react-router';

import { site } from '../../data/projects';
import { contact } from '../../data/contact';
import { jobs, numbers } from '../../data/work';
import Capabilities from '../../Components/Capabilities/Capabilities';

// The steps every change to this site goes through, shown in the
// pretend terminal at the top of the home page.
const pipeline: [step: string, meaning: string][] = [
  ['git push', 'change sent to GitHub'],
  ['test', 'Go + React tests pass'],
  ['build', 'Docker images built'],
  ['smoke test', 'app started and tested'],
  ['deploy', 'server pulls new images'],
  ['verify', 'live site on new version'],
];

// The three demos, right under the introduction.
const demos = [
  {
    to: '/sign-in',
    tag: 'OAuth 2.0 + JWT',
    title: 'Sign in with GitHub (OAuth)',
    text: 'Sign in and see what’s in your session token.',
    action: 'Try the sign-in',
  },
  {
    to: '/website-check',
    tag: 'Go',
    title: 'Check any website',
    text: 'Type in a website. The server checks its HTTPS, certificate and security settings.',
    action: 'Check a site',
  },
  {
    to: '/postgres',
    tag: 'PostgreSQL',
    title: 'Postgres Example',
    text: 'Check paving equipment in and out, and see the SQL that runs.',
    action: 'Open the list',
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
              Full-stack developer in Chilliwack, BC. I work with Next.js,
              React, Node.js, PostgreSQL, Docker, NGINX and GitHub Actions. I use
              AI to help write code, and nothing goes live until it’s tested and
              approved.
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
          <span className='label'>experience</span>
          <h2>Work experience</h2>
          <dl className='work-numbers'>
            {numbers.map((n) => (
              <div key={n.label}>
                <dt>{n.label}</dt>
                <dd>{n.value}</dd>
              </div>
            ))}
          </dl>
          <div className='jobs'>
            {jobs.map((j) => (
              <div key={j.company} className='job'>
                <h3>{j.title}</h3>
                <p className='job-where'>{j.company}, {j.years}</p>
                <ul className='check-list'>
                  {j.points.map((point) => <li key={point}>{point}</li>)}
                </ul>
              </div>
            ))}
          </div>
          <div className='btn-row'>
            <Link to='/resume' className='text-link'>See the full résumé</Link>
          </div>
        </div>
      </section>

      <section className='section section--soft'>
        <div className='container'>
          <span className='label'>demos</span>
          <h2>Try the demos</h2>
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

      <section className='section'>
        <div className='container'>
          <span className='label'>skills</span>
          <h2>Main skills</h2>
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
              <h2>Get in touch</h2>
              <p className='lead'>Email is the best way to reach me.</p>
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
