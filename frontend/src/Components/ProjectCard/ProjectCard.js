import React from 'react';
import { Link } from 'react-router-dom';

// One project in a grid: picture (if there is one), name, short summary,
// technology tags, and links.
export default function ProjectCard({ project }) {
  return (
    <article className='project-card'>
      <Link to={`/project/${project.slug}`} className='project-card-media' tabIndex='-1' aria-hidden='true'>
        {project.image ? (
          <img src={project.image} alt='' loading='lazy' />
        ) : (
          <span className='project-card-placeholder'>~/{project.slug}</span>
        )}
      </Link>

      <div className='project-card-body'>
        <span className='project-year'>{project.year}</span>
        <h3>
          <Link to={`/project/${project.slug}`}>{project.name}</Link>
        </h3>
        <p>{project.summary}</p>
        <TagList tags={project.tags} />
        <div className='project-card-links'>
          <Link to={`/project/${project.slug}`} className='text-link'>Details</Link>
          {project.links.map((link) => (
            <a key={link.url} href={link.url} className='text-link'>{link.label}</a>
          ))}
        </div>
      </div>
    </article>
  );
}

export function TagList({ tags }) {
  return (
    <ul className='tag-list' aria-label='Technologies'>
      {tags.map((tag) => <li key={tag}>{tag}</li>)}
    </ul>
  );
}
