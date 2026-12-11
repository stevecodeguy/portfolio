import React from 'react';
import { Link } from 'react-router-dom';

import capabilities from '../../data/capabilities';

// Grid of "what I can do" cards. Each card ends with links to the real
// code or write-up that proves it.
export default function Capabilities() {
  return (
    <div className='capability-grid'>
      {capabilities.map((c, i) => (
        <article key={c.title} className='capability'>
          <span className='capability-number'>{String(i + 1).padStart(2, '0')}</span>
          <h3>{c.title}</h3>
          <p>{c.text}</p>
          <div className='capability-proof'>
            <span>See:</span>
            {c.proof.map((p) =>
              p.url.startsWith('/') ? (
                <Link key={p.label} to={p.url} className='text-link'>{p.label}</Link>
              ) : (
                <a key={p.label} href={p.url} className='text-link'>{p.label}</a>
              ),
            )}
          </div>
        </article>
      ))}
    </div>
  );
}
