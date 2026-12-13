import DemoBar from '../../Components/DemoBar/DemoBar';
import LiveChecks from '../../Components/LiveChecks/LiveChecks';
import NextStep from '../../Components/NextStep/NextStep';
import PageHeader from '../../Components/PageHeader/PageHeader';

export default function WebsiteCheck() {
  return (
    <>
      <PageHeader label='go demo' title='Check any website'>
        Type in a website. The Go server checks its HTTPS, certificate and
        security settings. If you check stevecodeguy.com, it tests this site’s
        back end too.
      </PageHeader>

      <DemoBar />

      <section className='section'>
        <div className='container'>
          <LiveChecks />
          <p className='check-note'>
            It only reads public pages. You can run 10 checks every 10 minutes.
          </p>
        </div>
      </section>

      <NextStep title='Postgres Example' to='/postgres' label='Open the demo' />
    </>
  );
}
