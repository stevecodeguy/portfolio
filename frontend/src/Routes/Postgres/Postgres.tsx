import DemoBar from '../../Components/DemoBar/DemoBar';
import EquipmentDemo from '../../Components/EquipmentDemo/EquipmentDemo';
import NextStep from '../../Components/NextStep/NextStep';
import PageHeader from '../../Components/PageHeader/PageHeader';

export default function Postgres() {
  return (
    <>
      <PageHeader label='postgresql demo' title='Postgres Example'>
        Click any button to see the SQL it runs.
      </PageHeader>

      <DemoBar />

      <section className='section'>
        <div className='container'>
          <EquipmentDemo />
          <p className='check-note'>
            The equipment and crews are made up. Everyone shares the same list,
            and it resets every hour to preserve testing.
          </p>
        </div>
      </section>

      <section className='section section--soft' id='history'>
        <div className='container'>
          <h2>How the history works</h2>
          <p>
            Every check-out and return is saved in a history table by a
            PostgreSQL trigger.
          </p>
          <ol className='sign-in-steps'>
            <li>
              <strong>A machine is checked out or returned.</strong>
              <span>The server runs one UPDATE on the equipment table.</span>
            </li>
            <li>
              <strong>A trigger notices the crew changed.</strong>
              <span>It runs a function called save_equipment_history.</span>
            </li>
            <li>
              <strong>The function adds a row to the history table.</strong>
              <span>The row has the machine, who had it, who has it now, and the time.</span>
            </li>
          </ol>
          <p>
            The website can read the history but can’t change it. The newest
            100 changes are kept. Click “Show history” above to see the latest
            changes and the trigger’s code.
          </p>
        </div>
      </section>

      <NextStep title='Sign in with GitHub (OAuth)' to='/sign-in' label='Try the sign-in' />
    </>
  );
}
