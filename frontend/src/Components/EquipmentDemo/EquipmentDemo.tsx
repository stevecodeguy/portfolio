import { useEffect, useRef, useState } from 'react';

import type { Crew, Equipment, EquipmentReply, HistoryItem, RanQuery } from '../../api';

const repo = 'https://github.com/stevecodeguy/portfolio/blob/master/server';

type Show = 'all' | 'available' | 'out' | 'history';

// What one click did, and every query the server ran for it. The number goes
// up by one each time, so the SQL box knows to light up again.
type Log = { number: number; title: string; queries: RanQuery[] };

const LISTS: { show: Show; label: string }[] = [
  { show: 'all', label: 'Show everything' },
  { show: 'available', label: 'Show available' },
  { show: 'out', label: 'Show checked out' },
  { show: 'history', label: 'Show history' },
];

// Asks the Go server for something. Always returns an object: the reply, or
// { error } if the server could not be reached.
async function ask(path: string, options?: RequestInit): Promise<EquipmentReply> {
  try {
    const res = await fetch(`/api/equipment${path}`, { cache: 'no-store', ...options });
    return (await res.json()) as EquipmentReply;
  } catch {
    return { error: 'could not reach the equipment database' };
  }
}

function post(path: string, body: object = {}) {
  return ask(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export default function EquipmentDemo() {
  const [crews, setCrews] = useState<Crew[]>([]);
  const [crewId, setCrewId] = useState('');
  const [show, setShow] = useState<Show>('all');
  const [items, setItems] = useState<Equipment[] | null>(null); // null until the first reply
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [functionSQL, setFunctionSQL] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [log, setLog] = useState<Log>({ number: 0, title: '', queries: [] });

  // Replies can arrive after the visitor has left the page. Ignore those.
  const onPage = useRef(true);
  useEffect(() => {
    onPage.current = true;
    return () => { onPage.current = false; };
  }, []);

  // Runs one or more requests for one click, then shows the list again.
  // "done" is the message to show if it all worked.
  async function run(title: string, listToShow: Show, before?: () => Promise<EquipmentReply>, done = '') {
    setBusy(true);
    const replies = before ? [await before()] : [];
    const list = await ask(listToShow === 'history' ? '/history' : `?show=${listToShow}`);
    replies.push(list);
    if (!onPage.current) return;

    if (list.items) setItems(list.items);
    if (list.history) setHistory(list.history);
    if (list.function) setFunctionSQL(list.function);
    if (!list.error) setShow(listToShow);
    const failed = replies.find((r) => r.error);
    setMessage(failed ? `Not done: ${failed.error}.` : done);
    const queries = replies.flatMap((r) => r.query ?? []);
    setLog((last) => ({ number: last.number + 1, title, queries }));
    setBusy(false);
  }

  // When the page opens: load the crews for the menu, then the list.
  useEffect(() => {
    run('Page opened', 'all', async () => {
      const reply = await ask('/crews');
      const first = reply.crews?.[0];
      if (reply.crews && first && onPage.current) {
        setCrews(reply.crews);
        setCrewId(String(first.id));
      }
      return reply;
    });
  }, []);

  function checkOut(item: Equipment) {
    const crew = crews.find((c) => String(c.id) === crewId);
    if (!crew) return; // the button is off until the crews have loaded
    run(`Check out ${item.code} to ${crew.name}`, show, () => post(`/${item.id}/checkout`, { crew: crew.id }),
      `${item.code} is checked out. A trigger saved it in the history.`);
  }

  function bringBack(item: Equipment) {
    run(`Return ${item.code}`, show, () => post(`/${item.id}/return`),
      `${item.code} is returned. A trigger saved it in the history.`);
  }

  return (
    <div className='equipment'>
      <QueryLog log={log} follow={show !== 'history'} />

      <div className='equipment-bar'>
        <div className='equipment-filters' role='group' aria-label='Which equipment to show'>
          {LISTS.map((l) => (
            <button
              key={l.show}
              type='button'
              className='equipment-filter'
              aria-pressed={show === l.show}
              disabled={busy}
              onClick={() => run(l.label, l.show)}
            >
              {l.label}
            </button>
          ))}
        </div>
        <div className='equipment-crew'>
          <label htmlFor='equipment-crew'>Check out as</label>
          <select
            id='equipment-crew'
            value={crewId}
            disabled={crews.length === 0}
            onChange={(e) => setCrewId(e.target.value)}
          >
            {crews.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
      </div>

      <p className='equipment-message' role='status'>
        {message || countText(show, items, history)}
      </p>

      {show === 'history' && <History history={history} functionSQL={functionSQL} />}

      {show !== 'history' && items && items.length > 0 && (
        <table className='equipment-table'>
          <thead>
            <tr>
              <th scope='col'>Code</th>
              <th scope='col'>Machine</th>
              <th scope='col'>Type</th>
              <th scope='col'>Status</th>
              <th scope='col'><span className='visually-hidden'>Action</span></th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} data-code={item.code}>
                <td className='equipment-code'>{item.code}</td>
                <td className='equipment-name'>{item.name}</td>
                <td className='equipment-type'>{item.category}</td>
                <td className='equipment-status'><Status item={item} /></td>
                <td className='equipment-action'>
                  {item.crew ? (
                    <button type='button' className='btn btn--ghost' disabled={busy} onClick={() => bringBack(item)}>
                      Return
                    </button>
                  ) : (
                    <button type='button' className='btn btn--solid' disabled={busy || !crewId} onClick={() => checkOut(item)}>
                      Check out
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className='btn-row equipment-foot'>
        <button
          type='button'
          className='btn btn--ghost'
          disabled={busy}
          onClick={() => run('Reset the demo', 'all', () => post('/reset'))}
        >
          Reset the demo
        </button>
        <a className='text-link' href={`${repo}/equipment.sql`}>Tables and data (SQL)</a>
        <a className='text-link' href={`${repo}/equipment.go`}>Server code (Go)</a>
      </div>
    </div>
  );
}

function countText(show: Show, items: Equipment[] | null, history: HistoryItem[]) {
  if (items === null) return 'Asking the database…';
  if (show !== 'history') return `${items.length} ${items.length === 1 ? 'machine' : 'machines'}`;
  if (history.length === 0) return 'No changes yet. Check a machine out, then look here again.';
  return history.length === 1 ? 'The newest change' : `The newest ${history.length} changes`;
}

// The newest changes, then the trigger and its function that saved them.
function History({ history, functionSQL }: { history: HistoryItem[]; functionSQL: string }) {
  return (
    <>
      {history.length > 0 && (
        <table className='equipment-table history-table'>
          <thead>
            <tr>
              <th scope='col'>Code</th>
              <th scope='col'>Machine</th>
              <th scope='col'>Change</th>
              <th scope='col'>When</th>
            </tr>
          </thead>
          <tbody>
            {history.map((h) => (
              <tr key={h.id}>
                <td className='equipment-code'>{h.code}</td>
                <td className='equipment-name'>{h.name}</td>
                <td className='equipment-status'>{h.oldCrew ?? 'In the yard'} → {h.newCrew ?? 'In the yard'}</td>
                <td className='history-when'>{shortTime(h.changedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <section className='terminal history-function' aria-label='The trigger that fills the history'>
        <div className='terminal-bar'>
          <i /><i /><i />
          <span><b>The trigger that fills this table</b></span>
        </div>
        <pre tabIndex={0}>{functionSQL}</pre>
      </section>
    </>
  );
}

function shortTime(time: string) {
  return new Date(time).toLocaleString('en-CA', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function Status({ item }: { item: Equipment }) {
  if (!item.crew) return <span className='equipment-badge equipment-badge--in'>Available</span>;
  return (
    <>
      <span className={`equipment-badge equipment-badge--${item.overdue ? 'late' : 'out'}`}>
        {item.overdue ? 'Overdue' : 'Checked out'}
      </span>
      <span className='equipment-who'>{item.crew}, <span className='equipment-due'>due {item.dueBack && shortDate(item.dueBack)}</span></span>
    </>
  );
}

// "2026-12-14" → "Dec 14". The time is added so the browser reads it as a
// local day; without it, it would show the day before in Canada.
function shortDate(day: string) {
  return new Date(`${day}T00:00`).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });
}

// Sits above the buttons. With "follow" it stays on screen while the list
// scrolls, so every click shows its SQL. The history has nothing to click, and
// there the box would cover the trigger's code. It keeps one height, so the
// buttons below don't move.
function QueryLog({ log, follow }: { log: Log; follow: boolean }) {
  return (
    <section className={follow ? 'terminal query-log query-log--follow' : 'terminal query-log'} aria-label='SQL that just ran'>
      <div className='terminal-bar'>
        <i /><i /><i />
        <span><b>SQL that just ran</b>{log.title && ` · ${log.title}`}</span>
      </div>
      {/* A new key makes React build this part again: it lights up and starts
          at the top. tabIndex lets keyboard users scroll it. */}
      <div key={log.number} className='queries' tabIndex={0}>
        {log.queries.length === 0 && <p className='query-none'>{log.number === 0 ? 'Asking the database…' : 'No queries ran.'}</p>}
        {log.queries.map((q, i) => (
          <div key={`${i}-${q.sql}`} className='query'>
            <pre>{q.sql};</pre>
            <p>
              {q.params.map((value, n) => `$${n + 1} = ${value}`).concat(
                `${q.rows} ${q.rows === 1 ? 'row' : 'rows'} ${q.sql.startsWith('SELECT') ? 'found' : 'changed'}`,
                `${q.ms} ms`,
              ).join(' · ')}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
