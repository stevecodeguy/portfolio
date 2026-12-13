import { render, fireEvent, waitFor } from '@testing-library/react';

import type { Equipment, EquipmentReply, RanQuery } from '../../api';
import { find, type FetchOptions } from '../../test-helpers';
import EquipmentDemo from './EquipmentDemo';

type Broken = { down?: boolean; taken?: boolean };

// A pretend server with two machines. It only copies the shape of the real
// replies; the real SQL is tested in deploy/smoke-test.sh.
function fakeServer({ down = false, taken = false }: Broken) {
  const paver: Equipment = { id: 1, code: 'PV-01', name: 'Tracked asphalt paver', category: 'Paving', crew: 'Paving Crew A', checkedOutAt: '2026-12-11T09:00:00-08:00', dueBack: '2026-12-14', overdue: false };
  const roller: Equipment = { id: 2, code: 'RL-02', name: 'Rubber-tire roller', category: 'Compaction', crew: null, checkedOutAt: null, dueBack: null, overdue: false };
  const machines = [paver, roller];
  return vi.fn(async (path: string, options: FetchOptions = {}) => {
    const reply = (body: EquipmentReply) => ({ json: async () => body });
    const query = (sql: string, params: RanQuery['params'], rows: number): RanQuery => ({ sql, params, rows, ms: 0.4 });
    if (down) return reply({ error: 'the equipment database isn\'t available right now' });
    if (path.endsWith('/crews')) {
      return reply({ crews: [{ id: 1, name: 'Paving Crew A' }, { id: 4, name: 'Night Crew' }], query: query('SELECT id, name FROM crews', [], 2) });
    }
    if (path.endsWith('/checkout')) {
      const { crew } = JSON.parse(options.body ?? '');
      const q = (rows: number) => query('UPDATE equipment SET crew_id = $1 WHERE id = $2', [crew, 2], rows);
      if (taken) return reply({ error: 'someone already has that one', query: q(0) });
      Object.assign(roller, { crew: 'Night Crew', dueBack: '2026-12-15' });
      return reply({ query: q(1) });
    }
    if (path.endsWith('/history')) {
      return reply({
        history: roller.crew ? [{ id: 1, code: 'RL-02', name: 'Rubber-tire roller', oldCrew: null, newCrew: roller.crew, changedAt: '2026-12-12T16:39:00-08:00' }] : [],
        function: 'CREATE FUNCTION save_equipment_history()',
        query: query('SELECT * FROM equipment_history', [], roller.crew ? 1 : 0),
      });
    }
    const show = path.split('show=')[1];
    const items = machines.filter((m) => show === 'all' || (show === 'out') === Boolean(m.crew));
    return reply({ items, query: query(`SELECT * FROM equipment -- ${show}`, [], items.length) });
  });
}

async function open(broken: Broken = {}) {
  vi.stubGlobal('fetch', fakeServer(broken));
  const screen = render(<EquipmentDemo />);
  await waitFor(() => expect(screen.getByRole('status')).not.toHaveTextContent('Asking'));
  const row = (code: string) => screen.container.querySelector(`[data-code="${code}"]`);
  const log = () => find(screen.container, '.query-log');
  return { ...screen, row, log };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

test('shows what is checked out and what is available', async () => {
  const { row } = await open();
  expect(row('PV-01')).toHaveTextContent('Checked out');
  expect(row('PV-01')).toHaveTextContent('Paving Crew A, due Dec');
  expect(row('PV-01')).toHaveTextContent('14');
  expect(row('RL-02')).toHaveTextContent('Available');
});

test('a button shows the query that ran, as sent by the server', async () => {
  const { getByText, row, log } = await open();
  fireEvent.click(getByText('Show available'));
  await waitFor(() => expect(row('PV-01')).toBeNull());
  expect(row('RL-02')).not.toBeNull();
  expect(log()).toHaveTextContent('SELECT * FROM equipment -- available;');
  expect(log()).toHaveTextContent('1 row found');
});

test('checking out sends the chosen crew, then shows both queries', async () => {
  const { getByLabelText, getByText, row, log } = await open();
  fireEvent.change(getByLabelText('Check out as'), { target: { value: '4' } });
  fireEvent.click(getByText('Check out'));
  await waitFor(() => expect(row('RL-02')).toHaveTextContent('Night Crew'));
  expect(log()).toHaveTextContent('Check out RL-02 to Night Crew');
  expect(log()).toHaveTextContent('UPDATE equipment SET crew_id = $1 WHERE id = $2;');
  expect(log()).toHaveTextContent('$1 = 4 · $2 = 2 · 1 row changed');
  expect(log().querySelectorAll('.query')).toHaveLength(2);
});

test('the SQL is above the buttons, so it is seen first', async () => {
  const { getByText, log } = await open();
  expect(log()).toHaveTextContent('SQL that just ran');
  expect(log()).toHaveClass('query-log--follow');
  const order = log().compareDocumentPosition(getByText('Show available'));
  expect(order & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test('the history shows each change and the trigger that saved it', async () => {
  const { container, getByText, getByRole, row, log } = await open();
  fireEvent.click(getByText('Show history'));
  await waitFor(() => expect(getByRole('status')).toHaveTextContent('No changes yet'));

  fireEvent.click(getByText('Show everything'));
  await waitFor(() => expect(row('RL-02')).not.toBeNull());
  fireEvent.click(getByText('Check out'));
  await waitFor(() => expect(getByRole('status')).toHaveTextContent('RL-02 is checked out. A trigger saved it in the history.'));

  fireEvent.click(getByText('Show history'));
  await waitFor(() => expect(find(container, '.history-table')).toHaveTextContent('In the yard → Night Crew'));
  expect(find(container, '.history-function')).toHaveTextContent('CREATE FUNCTION save_equipment_history()');
  expect(log()).toHaveTextContent('SELECT * FROM equipment_history;');
  // Here the SQL box must not follow the page, or it covers the trigger's code.
  expect(log()).not.toHaveClass('query-log--follow');
});

test('says so when someone else got there first', async () => {
  const { getByText, getByRole, log } = await open({ taken: true });
  fireEvent.click(getByText('Check out'));
  await waitFor(() => expect(getByRole('status')).toHaveTextContent('someone already has that one'));
  expect(log()).toHaveTextContent('0 rows changed');
});

test('says so when the database is down', async () => {
  const { getByRole, container } = await open({ down: true });
  expect(getByRole('status')).toHaveTextContent('isn\'t available right now');
  expect(container.querySelector('table')).toBeNull();
});
