import React from 'react';
import { Link } from 'react-router-dom';

import logo from '../../Visual/Images/logo-gold.svg';
import { contact } from '../../data/contact';
import './Footer.css';

export default function Footer() {
  return (
    <footer className='site-footer'>
      <div className='container footer-inner'>
        <Link to='/' className='footer-brand'>
          <img src={logo} alt='' width='28' height='28' />
          Steve Gilkes
        </Link>

        <ul className='footer-links'>
          <li><a href={`mailto:${contact.email}`}>Email</a></li>
          <li><a href={contact.github}>GitHub</a></li>
          <li><a href={contact.linkedin}>LinkedIn</a></li>
          <li><a href={contact.siteSource}>Source for this site</a></li>
        </ul>

        <p className='footer-note'>© {new Date().getFullYear()} Steve Gilkes</p>
      </div>
    </footer>
  );
}
