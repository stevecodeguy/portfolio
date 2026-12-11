import React from 'react';

import { workProjects } from '../../data/projects';
import PageHeader from '../../Components/PageHeader/PageHeader';
import ProjectCard from '../../Components/ProjectCard/ProjectCard';
import GameList from '../../Components/GameList/GameList';

export default function ProjectsPage() {
  return (
    <>
      <PageHeader label='projects' title='My work'>
        Apps, sites and the systems behind them. Each one links to its code.
      </PageHeader>

      <section className='section section--soft'>
        <div className='container'>
          <div className='project-grid'>
            {workProjects.map((p) => <ProjectCard key={p.slug} project={p} />)}
          </div>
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
    </>
  );
}
