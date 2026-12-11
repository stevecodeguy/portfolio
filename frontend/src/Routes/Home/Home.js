import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';

import { workProjects } from '../../data/projects';
import { contact } from '../../data/contact';
import ProjectCard from '../../Components/ProjectCard/ProjectCard';
import Capabilities from '../../Components/Capabilities/Capabilities';

// The steps every change to this site goes through, shown in the
// pretend terminal at the top of the home page.
const pipeline = [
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

  const featured = workProjects.find((p) => p.featured);
  const others = workProjects.filter((p) => !p.featured);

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
              change. I use AI coding tools to move fast, and I review every
              line they write.
            </p>
            <div className='btn-row'>
              <Link to='/project/stevecodeguy' className='btn btn--solid'>Read the case study</Link>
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
            Or <Link to='/checks' className='text-link'>run the live checks</Link> and
            test the server yourself.
          </p>
          <Capabilities />
        </div>
      </section>

      {featured && (
        <section className='section section--dark'>
          <div className='container featured-grid'>
            <div>
              <span className='label'>featured project</span>
              <h2>{featured.name}</h2>
              <p className='lead'>{featured.summary}</p>
              <div className='btn-row'>
                <Link to={`/project/${featured.slug}`} className='btn btn--solid'>Read the case study</Link>
                <a href={contact.siteSource} className='btn btn--ghost'>Read the code</a>
              </div>
            </div>
            <div className='featured-card'>
              <ul className='check-list'>
                {featured.highlights.map((h) => <li key={h}>{h}</li>)}
              </ul>
            </div>
          </div>
        </section>
      )}

      <section className='section' id='about'>
        <div className='container about-grid'>
          <div>
            <span className='label'>about</span>
            <h2>Hi there!</h2>
            <p>
              I’m Steve Gilkes, a developer who builds practical web apps that
              people actually use. I’ve built websites for local businesses and
              clubs, and the server this site runs on.
            </p>
            <p>
              My favourite projects are the ones where I get to sit with the
              people who will use the tool, learn how they work, and keep
              improving it after it launches.
            </p>
            <div className='btn-row'>
              <Link to='/projects' className='btn btn--solid'>All projects</Link>
              <Link to='/skills' className='btn btn--ghost'>My skills</Link>
            </div>
          </div>

          <div>
            <span className='label'>other work</span>
            <div className='project-grid project-grid--tight'>
              {others.map((p) => <ProjectCard key={p.slug} project={p} />)}
            </div>
          </div>
        </div>
      </section>

      <section className='section' style={{ paddingTop: 0 }}>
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
