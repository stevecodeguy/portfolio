import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';

import type { ErrorReply, ScanReport } from '../../api';
import ownSiteChecks, { type OwnCheck } from '../../data/liveChecks';

export const DEFAULT_SITE = 'stevecodeguy.com';
const SCAN_CODE = 'https://github.com/stevecodeguy/portfolio/blob/master/server/scan.go';

// How the visit to the website is going.
type Scan =
  | { state: 'running' }
  | { state: 'error'; message: string }
  | ({ state: 'done' } & ScanReport);

// How one check is going. "got" and "ms" are there once it has finished.
type State = 'idle' | 'running' | 'pass' | 'fail' | 'skip';
type Result = { state: State; got?: string; ms?: number };

type Row = Result & {
  id: string;
  title: string;
  why: string;
  request?: string;
  expect: string;
  code: string;
};

// The site name from whatever was typed: no scheme, path, port or "www.".
export function siteName(typed: string) {
  return typed
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, '')
    .replace(/[/?#].*$/, '')
    .replace(/:\d+$/, '')
    .replace(/\.$/, '')
    .replace(/^www\./, '');
}

// Is this the site the visitor is on right now (or stevecodeguy.com)?
// Only then can the back-end checks run: they talk to this page's server.
export function isThisSite(typed: string) {
  const name = siteName(typed);
  const here = window.location.hostname.replace(/^www\./, '');
  return name === DEFAULT_SITE || name === here;
}

// The reason inside an error. JavaScript allows throwing anything, so it
// may not be a real Error.
function reason(err: unknown) {
  return err instanceof Error ? err.message : String(err);
}

// Asks the Go server to check a website.
async function scanSite(typed: string): Promise<Scan> {
  try {
    const res = await fetch(`/api/scan?url=${encodeURIComponent(typed)}`, { cache: 'no-store' });
    if (res.status !== 200) {
      const { error } = (await res.json()) as ErrorReply;
      return { state: 'error', message: error || `the checker answered ${res.status}` };
    }
    return { state: 'done', ...((await res.json()) as ScanReport) };
  } catch (err) {
    return { state: 'error', message: `could not reach the checker (${reason(err)})` };
  }
}

// Runs this site's back-end checks one by one, reporting each as it ends.
async function runOwnChecks(checks: OwnCheck[], report: (id: string, result: Result) => void) {
  for (const check of checks) {
    report(check.id, { state: 'running' });
    const started = performance.now();
    let result: Result;
    try {
      const out = await check.run();
      result = { state: out.pass ? 'pass' : 'fail', got: out.got };
    } catch (err) {
      result = { state: 'fail', got: `error: ${reason(err)}` };
    }
    result.ms = Math.round(performance.now() - started);
    report(check.id, result);
  }
}

export default function LiveChecks({ checks = ownSiteChecks }: { checks?: OwnCheck[] }) {
  const navigate = useNavigate();
  const location = useLocation();
  const fromAddress = new URLSearchParams(location.search).get('url');

  const [typed, setTyped] = useState(fromAddress || DEFAULT_SITE);
  const [running, setRunning] = useState(false);
  const [checked, setChecked] = useState(''); // the website last checked, or empty
  const [scan, setScan] = useState<Scan | null>(null);
  const [own, setOwn] = useState<Record<string, Result>>({});

  async function run(event: FormEvent) {
    event.preventDefault();
    const target = typed.trim() || DEFAULT_SITE;
    setTyped(target);
    setRunning(true);
    setChecked(target);
    setScan({ state: 'running' });
    setOwn({});

    // Keep the site in the address bar, so a result can be shared.
    navigate({
      search: target === DEFAULT_SITE ? '' : `?url=${encodeURIComponent(target)}`,
      hash: '#checks', // the page opens at the checker, not at the top
    }, { replace: true });

    const scanning = scanSite(target).then(setScan);
    if (isThisSite(target)) {
      await runOwnChecks(checks, (id, result) => setOwn((r) => ({ ...r, [id]: result })));
    }
    await scanning;
    setRunning(false);
  }

  const showOwn = checked !== '' && isThisSite(checked);

  return (
    <div className='live-checks'>
      <form className='site-form' onSubmit={run}>
        <label htmlFor='site-address'>Website to check</label>
        <div className='site-form-row'>
          <input
            id='site-address'
            type='text'
            inputMode='url'
            autoComplete='off'
            spellCheck='false'
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder={DEFAULT_SITE}
          />
          <button type='submit' className='btn btn--solid' disabled={running}>
            {running ? 'Checking…' : 'Run checks'}
          </button>
        </div>
        <p className='site-form-hint'>
          Any public website works. Try your own, or a big one like github.com.
        </p>
      </form>

      {scan && (
        <section className='check-group' aria-label='Website checks'>
          <div className='check-group-head'>
            <h3>Website checks: {siteName(checked)}</h3>
            <p className='live-checks-summary' role='status'>
              {scan.state === 'running' && 'The server is visiting the site…'}
              {scan.state === 'error' && `Not checked: ${scan.message}`}
              {scan.state === 'done' && `${summary(scan.checks)} · ${scan.ms} ms`}
            </p>
          </div>
          {scan.state === 'done' && (
            <CheckRows
              rows={scan.checks.map((c) => ({ ...c, code: SCAN_CODE }))}
            />
          )}
        </section>
      )}

      {showOwn && (
        <section className='check-group' aria-label='This site’s back end'>
          <div className='check-group-head'>
            <h3>This site’s back end</h3>
            <p className='live-checks-summary'>
              {Object.keys(own).length === checks.length && Object.values(own).every((r) => r.state !== 'running')
                ? summary(Object.values(own))
                : 'Your browser is testing the Go server directly…'}
            </p>
          </div>
          <CheckRows
            rows={checks.map((c) => ({
              id: c.id,
              title: c.title,
              why: c.why,
              request: c.request,
              expect: c.expect,
              code: c.code,
              ...(own[c.id] || { state: 'idle' }),
            }))}
          />
        </section>
      )}
    </div>
  );
}

function summary(rows: { state: State }[]) {
  const count = (s: State) => rows.filter((r) => r.state === s).length;
  const skipped = count('skip');
  return `${count('pass')} passed, ${count('fail')} failed${skipped ? `, ${skipped} skipped` : ''}`;
}

function CheckRows({ rows }: { rows: Row[] }) {
  return (
    <ol className='check-rows'>
      {rows.map((r) => (
        <li key={r.id} className={`check-row check-row--${r.state}`} data-check={r.id}>
          <span className='check-badge'>{badgeText(r.state)}</span>
          <div className='check-main'>
            <h4>{r.title}</h4>
            <p>{r.why}</p>
            <dl className='check-io'>
              {r.request && <div><dt>sends</dt><dd>{r.request}</dd></div>}
              <div><dt>expects</dt><dd>{r.expect}</dd></div>
              {r.got !== undefined && (
                <div>
                  <dt>got</dt>
                  <dd>
                    {r.got}
                    {r.ms !== undefined && <span className='check-ms'> · {r.ms} ms</span>}
                  </dd>
                </div>
              )}
            </dl>
          </div>
          <a className='text-link check-code' href={r.code}>Code</a>
        </li>
      ))}
    </ol>
  );
}

function badgeText(state: State) {
  switch (state) {
    case 'pass': return 'PASS';
    case 'fail': return 'FAIL';
    case 'skip': return 'SKIP';
    case 'running': return '…';
    default: return '—';
  }
}
