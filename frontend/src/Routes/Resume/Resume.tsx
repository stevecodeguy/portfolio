import NextStep from '../../Components/NextStep/NextStep';
import PageHeader from '../../Components/PageHeader/PageHeader';

// The file is frontend/public/resume.pdf. To update it, see frontend/README.md.
const FILE = '/resume.pdf';

export default function Resume() {
  return (
    <>
      <PageHeader label='experience' title='Résumé'>
        Full-stack developer in Chilliwack, BC.
        <div className='btn-row'>
          <a href={FILE} download='Steve Gilkes - Software Developer Resume.pdf' className='btn btn--solid'>Download PDF</a>
          <a href={FILE} target='_blank' rel='noreferrer' className='btn btn--ghost'>Open in a new tab</a>
        </div>
      </PageHeader>

      {/* Hidden on phones, which often show only the first page of a PDF in a
          frame, or nothing. "lazy" means phones don't fetch it either. */}
      <section className='section section--soft resume-section'>
        <div className='container'>
          <iframe className='resume-frame' src={FILE} title='Steve Gilkes’s résumé' loading='lazy' />
        </div>
      </section>

      {/* Light, because on phones it comes right after the dark heading. */}
      <NextStep title='Try the demos' to='/demos' label='Go to demos' light />
    </>
  );
}
