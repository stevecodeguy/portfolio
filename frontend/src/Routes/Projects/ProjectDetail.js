import React from 'react';
import { Link, useParams } from 'react-router-dom';

import projects from '../../data/projects';
import PageHeader from '../../Components/PageHeader/PageHeader';
import { TagList } from '../../Components/ProjectCard/ProjectCard';
import NotFound from '../NotFound/NotFound';

// One project's own page, at /project/<slug>, for example /project/pizza.
export default function ProjectDetail() {
  const { slug } = useParams();
  const project = projects.find((p) => p.slug === slug);

  if (!project) {
    return <NotFound />;
  }

  return (
    <>
      <PageHeader label={`projects / ${project.slug}`} title={project.name} />

      <section className='section'>
        <div className={project.image ? 'container project-detail' : 'container project-detail project-detail--text-only'}>
          {project.image && (
            <img className='project-detail-image' src={project.image} alt={`Screenshot of ${project.name}`} />
          )}

          <div className='project-detail-text'>
            <p className='lead'>{project.summary}</p>

            {project.highlights && (
              <ul className='check-list'>
                {project.highlights.map((h) => <li key={h}>{h}</li>)}
              </ul>
            )}

            <h3>Built with</h3>
            <TagList tags={project.tags} />

            <div className='btn-row'>
              {project.links.map((link, i) => (
                <a
                  key={link.url}
                  href={link.url}
                  className={i === 0 ? 'btn btn--solid' : 'btn btn--ghost'}
                >
                  {link.label}
                </a>
              ))}
              <Link to='/projects' className='btn btn--ghost'>All projects</Link>
            </div>
          </div>
        </div>
      </section>

      {project.caseStudy && (
        <section className='section section--soft'>
          <div className='container'>
            <span className='label'>case study</span>
            <h2>How it was built</h2>
            <div className='case-study'>
              {project.caseStudy.map((part) => (
                <article key={part.heading}>
                  <h3>{part.heading}</h3>
                  <p>{part.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
