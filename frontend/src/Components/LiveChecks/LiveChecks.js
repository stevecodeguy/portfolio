import React, { useState } from 'react';

import liveChecks from '../../data/liveChecks';

// Runs each live check one after another and shows the result of each.
// Nothing runs until the visitor presses the button.
//
// A result is one of:
//   { state: 'idle' }                     not run yet
//   { state: 'running' }
//   { state: 'pass' | 'fail' | 'skip', got, ms }
export default function LiveChecks({ checks = liveChecks }) {
  const [results, setResults] = useState({});
  const [running, setRunning] = useState(false);

  async function runAll() {
    setRunning(true);
    setResults({});
    for (const check of checks) {
      setResults((r) => ({ ...r, [check.id]: { state: 'running' } }));
      const started = performance.now();
      let result;
      try {
        const out = await check.run();
        const state = out.skip ? 'skip' : out.pass ? 'pass' : 'fail';
        result = { state, got: out.got };
      } catch (err) {
        // A network error or a reply that is not what we expected.
        result = { state: 'fail', got: `error: ${err.message}` };
      }
      result.ms = Math.round(performance.now() - started);
      setResults((r) => ({ ...r, [check.id]: result }));
    }
    setRunning(false);
  }

  const done = Object.values(results).filter((r) => r.state !== 'running');
  const passed = done.filter((r) => r.state === 'pass').length;
  const failed = done.filter((r) => r.state === 'fail').length;
  const finished = !running && done.length === checks.length;

  return (
    <div className='live-checks'>
      <div className='live-checks-bar'>
        <button type='button' className='btn btn--solid' onClick={runAll} disabled={running}>
          {running ? 'Running…' : done.length ? 'Run again' : 'Run all checks'}
        </button>
        <p className='live-checks-summary' role='status'>
          {finished
            ? `${passed} passed, ${failed} failed${done.length - passed - failed ? `, ${done.length - passed - failed} skipped` : ''}`
            : running
              ? `Checking ${done.length + 1} of ${checks.length}…`
              : `${checks.length} checks, run from your browser against the live server.`}
        </p>
      </div>

      <ol className='check-rows'>
        {checks.map((check) => {
          const r = results[check.id] || { state: 'idle' };
          return (
            <li key={check.id} className={`check-row check-row--${r.state}`} data-check={check.id}>
              <span className='check-badge'>{badgeText(r.state)}</span>
              <div className='check-main'>
                <h3>{check.title}</h3>
                <p>{check.why}</p>
                <dl className='check-io'>
                  <div><dt>sends</dt><dd>{check.request}</dd></div>
                  <div><dt>expects</dt><dd>{check.expect}</dd></div>
                  {r.got !== undefined && (
                    <div><dt>got</dt><dd>{r.got} <span className='check-ms'>· {r.ms} ms</span></dd></div>
                  )}
                </dl>
              </div>
              <a className='text-link check-code' href={check.code}>Code</a>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function badgeText(state) {
  switch (state) {
    case 'pass': return 'PASS';
    case 'fail': return 'FAIL';
    case 'skip': return 'SKIP';
    case 'running': return '…';
    default: return '—';
  }
}
