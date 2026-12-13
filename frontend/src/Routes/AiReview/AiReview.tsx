import { steps } from '../../data/aiReview';
import { beforeAi } from '../../data/work';
import NextStep from '../../Components/NextStep/NextStep';
import PageHeader from '../../Components/PageHeader/PageHeader';

export default function AiReview() {
  return (
    <>
      <PageHeader label='ai review' title='Checking AI code'>
        Claude Code wrote most of the code for this site. This is how it gets checked.
      </PageHeader>

      <section className='section section--soft'>
        <div className='container'>
          <h2>The process</h2>
          <ul className='check-list check-list--columns'>
            {steps.map((s) => <li key={s}>{s}</li>)}
          </ul>
        </div>
      </section>

      <section className='section'>
        <div className='container'>
          <h2>Before AI</h2>
          <p>{beforeAi.summary}</p>
          <dl className='before-ai'>
            {beforeAi.examples.map((e) => (
              <div key={e.year}>
                <dt>{e.year}</dt>
                <dd>{e.text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <NextStep title='Test the server yourself' to='/website-check' label='Run the checks' />
    </>
  );
}
