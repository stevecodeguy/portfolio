import { useEffect, useState } from 'react';
import { Link } from 'react-router';

import './DemoBar.css';

// The sections of the Demos page, in page order. "id" is the section's id.
const sections = [
  { id: 'checks', label: 'Website check' },
  { id: 'equipment', label: 'Equipment' },
  { id: 'oauth', label: 'Sign-in' },
  { id: 'games', label: 'Games' },
];

// The last section whose top has reached the bar is the one being read.
function sectionInView(barBottom: number) {
  let current = '';
  for (const s of sections) {
    const el = document.getElementById(s.id);
    if (el && el.getBoundingClientRect().top <= barBottom + 80) current = s.id;
  }
  return current;
}

// A bar of buttons that stays under the site header while the page scrolls.
// In testing, someone who landed on the first demo never found the others.
export default function DemoBar() {
  const [current, setCurrent] = useState('');

  useEffect(() => {
    function update() {
      const bar = document.getElementById('demo-bar');
      if (bar) setCurrent(sectionInView(bar.getBoundingClientRect().bottom));
    }
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);

  return (
    <nav id='demo-bar' className='demo-bar' aria-label='Demos on this page'>
      <div className='container demo-bar-inner'>
        <span className='demo-bar-title' aria-hidden='true'>Demos</span>
        {sections.map((s) => (
          <Link
            key={s.id}
            to={`/demos#${s.id}`}
            className={current === s.id ? 'is-current' : undefined}
            aria-current={current === s.id ? 'location' : undefined}
          >
            {s.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
