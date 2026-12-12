import { steps, findings } from '../../data/aiReview';
import NextStep from '../../Components/NextStep/NextStep';
import PageHeader from '../../Components/PageHeader/PageHeader';

export default function AiReview() {
  return (
    <>
      <PageHeader label='ai review' title='How I check AI-written code'>
        An AI assistant wrote most of the code behind this site. It’s fast, and
        it’s sometimes confidently wrong. Here is how I work with it, and real
        problems the checks found.
      </PageHeader>

      <section className='section'>
        <div className='container'>
          <span className='label'>found and fixed</span>
          <h2>Real problems from this project</h2>
          <p className='lead'>
            Some were caught before release. Others were live until a later
            review found them.
          </p>
          <div className='findings'>
            {findings.map((f) => (
              <article key={f.id} className='finding'>
                <h3>{f.title}</h3>
                <dl>
                  <dt>What was wrong</dt>
                  <dd>{f.wrong}</dd>
                  <dt>How it was found</dt>
                  <dd>{f.found}</dd>
                  <dt>What changed</dt>
                  <dd>{f.fixed}</dd>
                </dl>
                <p className='finding-links'>
                  {f.links.map((l) => (
                    <a key={l.url} href={l.url} className='text-link'>{l.label}</a>
                  ))}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className='section section--soft'>
        <div className='container'>
          <span className='label'>how i work</span>
          <h2>Six habits that catch them</h2>
          <ol className='habits'>
            {steps.map((s) => (
              <li key={s.title}>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
          <div className='btn-row'>
            <a href='https://github.com/stevecodeguy/portfolio/pulls?q=is%3Apr+is%3Amerged+author%3Astevecodeguy' className='btn btn--ghost'>See the pull requests</a>
          </div>
        </div>
      </section>

      <NextStep
        title='Test the server yourself'
        text='Send it forged signatures and fake sign-in tokens from your browser, and watch it refuse them.'
        to='/demos#checks'
        label='Run the checks'
      />
    </>
  );
}
