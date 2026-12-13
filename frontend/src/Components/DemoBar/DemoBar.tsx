import { NavLink } from 'react-router';

import './DemoBar.css';

const pages = [
  { to: '/demos', label: 'All demos' },
  { to: '/website-check', label: 'Website check' },
  { to: '/postgres', label: 'Postgres' },
  { to: '/sign-in', label: 'OAuth' },
];

// A bar of buttons under the site header, on the Demos page and on each demo.
// In testing, someone who opened the first demo never found the others.
export default function DemoBar() {
  return (
    <nav className='demo-bar' aria-label='Demos'>
      <div className='container demo-bar-inner'>
        {pages.map((p) => (
          <NavLink key={p.to} to={p.to} className={({ isActive }) => (isActive ? 'is-current' : undefined)}>
            {p.label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
