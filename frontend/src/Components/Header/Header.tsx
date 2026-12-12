import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router';

import logo from '../../Visual/Images/logo-gold.svg';
import './Header.css';

const links = [
  { to: '/demos', label: 'Demos' },
  { to: '/case-study', label: 'Case study' },
  { to: '/ai-review', label: 'AI review' },
  { to: '/skills', label: 'Skills' },
  { to: '/resume', label: 'Résumé' },
];

export default function Header() {
  // On small screens the menu is hidden behind a button.
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();

  // Close the menu after moving to another page.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <header className='site-header'>
      <a className='skip-link' href='#main'>Skip to content</a>

      <Link to='/' className='brand'>
        <img src={logo} alt='' width='30' height='30' />
        Steve Gilkes
      </Link>

      <button
        type='button'
        className='menu-toggle'
        aria-expanded={open}
        aria-controls='site-nav'
        onClick={() => setOpen(!open)}
      >
        <span className='menu-bars' aria-hidden='true' />
        <span className='visually-hidden'>Menu</span>
      </button>

      <nav
        id='site-nav'
        className={open ? 'site-nav is-open' : 'site-nav'}
        aria-label='Main'
      >
        <ul>
          {links.map((link) => (
            <li key={link.to}>
              <NavLink to={link.to} className={({ isActive }) => (isActive ? 'is-active' : undefined)}>
                {link.label}
              </NavLink>
            </li>
          ))}
          <li>
            <NavLink to='/contact' className='nav-contact'>Contact</NavLink>
          </li>
        </ul>
      </nav>
    </header>
  );
}
