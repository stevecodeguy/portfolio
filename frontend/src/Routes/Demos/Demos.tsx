import { Link, Navigate, useLocation } from 'react-router';

import { demos } from '../../data/demos';
import DemoBar from '../../Components/DemoBar/DemoBar';
import GameList from '../../Components/GameList/GameList';
import NextStep from '../../Components/NextStep/NextStep';
import PageHeader from '../../Components/PageHeader/PageHeader';

// Says what each demo is and how to use it. The demos have their own pages.
export default function Demos() {
  const { hash, search } = useLocation();

  // Old links: the case study and the website checker used to be on this page.
  if (hash === '#site') return <Navigate replace to='/case-study' />;
  if (new URLSearchParams(search).has('url')) return <Navigate replace to={`/website-check${search}`} />;

  return (
    <>
      <PageHeader label='try it' title='Demos'>
        What each demo does and how to use it.
      </PageHeader>

      <DemoBar />

      <section className='section'>
        <div className='container'>
          {demos.map((d) => (
            <article key={d.id} id={d.id} className='demo-doc'>
              <div>
                <span className='label'>{d.tag}</span>
                <h2>{d.title}</h2>
                <p>{d.text}</p>
                <Link to={d.to} className='btn btn--solid'>{d.action}</Link>
              </div>
              <div>
                <h3>How to use it</h3>
                <ol>
                  {d.steps.map((s) => <li key={s}>{s}</li>)}
                </ol>
                {d.note && <p className='demo-doc-note'>{d.note}</p>}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className='section section--soft' id='games'>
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
