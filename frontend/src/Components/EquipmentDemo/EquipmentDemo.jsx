import { useEffect, useRef, useState } from 'react';

const repo = 'https://github.com/stevecodeguy/portfolio/blob/master/server';

const LISTS = [
  { show: 'all', label: 'Show everything' },
  { show: 'available', label: 'Show available' },
  { show: 'out', label: 'Show checked out' },
];

// Asks the Go server for something. Always returns an object: the reply, or
// { error } if the server could not be reached.
async function ask(path, options) {
  try {
    const res = await fetch(`/api/equipment${path}`, { cache: 'no-store', ...options });
    return await res.json();
  } catch (err) {
    return { error: 'could not reach the equipment database' };
  }
}

function post(path, body) {
  return ask(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
}

function doNothing() {}

// onLoaded is called once, after the list first appears.
export default function EquipmentDemo({ onLoaded = doNothing }) {
  const [crews, setCrews] = useState([]);
  const [crewId, setCrewId] = useState('');
  const [show, setShow] = useState('all');
  const [items, setItems] = useState(null); // null until the first reply
  const [ready, setReady] = useState(false); // true once the first list has loaded
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  // What the last click did, and every query the server ran for it.
  const [log, setLog] = useState({ title: '', queries: [] });

  // Replies can arrive after the visitor has left the page. Ignore those.
  const onPage = useRef(true);
  useEffect(() => () => { onPage.current = false; }, []);

  // Runs one or more requests for one click, then shows the list again.
  async function run(title, listToShow, before) {
    setBusy(true);
    const replies = before ? [await before()] : [];
    const list = await ask(`?show=${listToShow}`);
    replies.push(list);
    if (!onPage.current) return;

    if (list.items) {
      setItems(list.items);
      setShow(listToShow);
    }
    const failed = replies.find((r) => r.error);
    setMessage(failed ? `Not done: ${failed.error}.` : '');
    setLog({ title, queries: replies.filter((r) => r.query).map((r) => r.query) });
    setBusy(false);
  }

  // When the page opens: load the crews for the menu, then the list.
  useEffect(() => {
    run('Page opened', 'all', async () => {
      const reply = await ask('/crews');
      if (reply.crews && reply.crews.length > 0 && onPage.current) {
        setCrews(reply.crews);
        setCrewId(String(reply.crews[0].id));
      }
      return reply;
    }).then(() => {
      if (onPage.current) setReady(true);
    });
  }, []);

  // Runs after React has put the list on the page, so anything below it is
  // in its final place.
  useEffect(() => {
    if (ready) onLoaded();
  }, [ready, onLoaded]);

  function checkOut(item) {
    const crew = crews.find((c) => String(c.id) === crewId);
    run(`Check out ${item.code} to ${crew.name}`, show, () => post(`/${item.id}/checkout`, { crew: crew.id }));
  }

  function bringBack(item) {
    run(`Return ${item.code}`, show, () => post(`/${item.id}/return`));
  }

  function showQueries(event) {
    event.preventDefault(); // scroll there without changing the address
    document.getElementById('queries').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  return (
    <div className='equipment'>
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
        {message || (items === null ? 'Asking the database…' : `${items.length} ${items.length === 1 ? 'machine' : 'machines'}`)}
        {log.queries.length > 0 && (
          <>
            {' · '}
            <a href='#queries' onClick={showQueries}>
              {log.queries.length === 1 ? 'See the query that ran' : `See the ${log.queries.length} queries that ran`}
            </a>
          </>
        )}
      </p>

      {items && items.length > 0 && (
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

      <QueryLog log={log} />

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

function Status({ item }) {
  if (!item.crew) return <span className='equipment-badge equipment-badge--in'>Available</span>;
  return (
    <>
      <span className={`equipment-badge equipment-badge--${item.overdue ? 'late' : 'out'}`}>
        {item.overdue ? 'Overdue' : 'Checked out'}
      </span>
      <span className='equipment-who'>{item.crew}, <span className='equipment-due'>due {shortDate(item.dueBack)}</span></span>
    </>
  );
}

// "2026-12-14" → "Dec 14". The time is added so the browser reads it as a
// local day; without it, it would show the day before in Canada.
function shortDate(day) {
  return new Date(`${day}T00:00`).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });
}

function QueryLog({ log }) {
  return (
    <section id='queries' className='terminal query-log' aria-label='Queries PostgreSQL ran'>
      <div className='terminal-bar'>
        <i /><i /><i />
        <span>PostgreSQL{log.title && ` · ${log.title}`}</span>
      </div>
      {log.queries.length === 0 && <p className='query-none'>No queries ran.</p>}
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
    </section>
  );
}
