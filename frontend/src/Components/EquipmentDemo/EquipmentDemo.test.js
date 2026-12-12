import React from 'react';
import { render, fireEvent, wait } from '@testing-library/react';

import EquipmentDemo from './EquipmentDemo';

// A pretend server with two machines. It only copies the shape of the real
// replies; the real SQL is tested in deploy/smoke-test.sh.
function fakeServer({ down = false, taken = false } = {}) {
  const machines = [
    { id: 1, code: 'PV-01', name: 'Tracked asphalt paver', category: 'Paving', crew: 'Paving Crew A', dueBack: '2026-12-14', overdue: false },
    { id: 2, code: 'RL-02', name: 'Rubber-tire roller', category: 'Compaction', crew: null, dueBack: null, overdue: false },
  ];
  return jest.fn(async (path, options = {}) => {
    const reply = (body) => ({ json: async () => body });
    const query = (sql, params, rows) => ({ sql, params, rows, ms: 0.4 });
    if (down) return reply({ error: 'the equipment database isn\'t available right now' });
    if (path.endsWith('/crews')) {
      return reply({ crews: [{ id: 1, name: 'Paving Crew A' }, { id: 4, name: 'Night Crew' }], query: query('SELECT id, name FROM crews', [], 2) });
    }
    if (path.endsWith('/checkout')) {
      const { crew } = JSON.parse(options.body);
      const q = (rows) => query('UPDATE equipment SET crew_id = $1 WHERE id = $2', [crew, 2], rows);
      if (taken) return reply({ error: 'someone already has that one', query: q(0) });
      Object.assign(machines[1], { crew: 'Night Crew', dueBack: '2026-12-15' });
      return reply({ query: q(1) });
    }
    const show = path.split('show=')[1];
    const items = machines.filter((m) => show === 'all' || (show === 'out') === Boolean(m.crew));
    return reply({ items, query: query(`SELECT * FROM equipment -- ${show}`, [], items.length) });
  });
}

async function open(options) {
  global.fetch = fakeServer(options);
  const screen = render(<EquipmentDemo />);
  await wait(() => expect(screen.getByRole('status')).not.toHaveTextContent('Asking'));
  const row = (code) => screen.container.querySelector(`[data-code="${code}"]`);
  const log = () => screen.container.querySelector('.query-log');
  return { ...screen, row, log };
}

afterEach(() => {
  delete global.fetch;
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
  await wait(() => expect(row('PV-01')).toBeNull());
  expect(row('RL-02')).not.toBeNull();
  expect(log()).toHaveTextContent('SELECT * FROM equipment -- available;');
  expect(log()).toHaveTextContent('1 row found');
});

test('checking out sends the chosen crew, then shows both queries', async () => {
  const { getByLabelText, getByText, row, log } = await open();
  fireEvent.change(getByLabelText('Check out as'), { target: { value: '4' } });
  fireEvent.click(getByText('Check out'));
  await wait(() => expect(row('RL-02')).toHaveTextContent('Night Crew'));
  expect(log()).toHaveTextContent('Check out RL-02 to Night Crew');
  expect(log()).toHaveTextContent('UPDATE equipment SET crew_id = $1 WHERE id = $2;');
  expect(log()).toHaveTextContent('$1 = 4 · $2 = 2 · 1 row changed');
  expect(log().querySelectorAll('.query')).toHaveLength(2);
});

test('links to the queries, which may be below the screen', async () => {
  const { getByText } = await open();
  const scrolledTo = [];
  Element.prototype.scrollIntoView = function scrollIntoView() { scrolledTo.push(this.id); };
  fireEvent.click(getByText('See the 2 queries that ran'));
  expect(scrolledTo).toEqual(['queries']);
});

test('says so when someone else got there first', async () => {
  const { getByText, getByRole, log } = await open({ taken: true });
  fireEvent.click(getByText('Check out'));
  await wait(() => expect(getByRole('status')).toHaveTextContent('someone already has that one'));
  expect(log()).toHaveTextContent('0 rows changed');
});

test('says so when the database is down', async () => {
  const { getByRole, container } = await open({ down: true });
  expect(getByRole('status')).toHaveTextContent('isn\'t available right now');
  expect(container.querySelector('table')).toBeNull();
});
