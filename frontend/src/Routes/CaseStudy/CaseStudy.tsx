import { site } from '../../data/projects';
import NextStep from '../../Components/NextStep/NextStep';
import PageHeader from '../../Components/PageHeader/PageHeader';
import TagList from '../../Components/TagList/TagList';

export default function CaseStudy() {
  return (
    <>
      <PageHeader label='case study' title='How this site is built'>
        {site.summary}
      </PageHeader>

      <section className='section'>
        <div className='container'>
          <h2>The decisions behind it</h2>
          <div className='case-study'>
            {site.caseStudy.map((part) => (
              <article key={part.heading}>
                <h3>{part.heading}</h3>
                <p>{part.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className='section section--soft'>
        <div className='container'>
          <h2>What’s in it</h2>
          <ul className='check-list check-list--columns'>
            {[...site.highlights, ...site.moreHighlights].map((h) => <li key={h}>{h}</li>)}
          </ul>
          <TagList tags={site.tags} />
          <div className='btn-row'>
            {site.links.map((link, i) => (
              <a
                key={link.url}
                href={link.url}
                className={i === 0 ? 'btn btn--solid' : 'btn btn--ghost'}
              >
                {link.label}
              </a>
            ))}
          </div>
        </div>
      </section>

      <NextStep
        title='How I check AI-written code'
        text='Real problems found in this project, how they were found, and what changed.'
        to='/ai-review'
        label='See the AI review'
      />
    </>
  );
}
