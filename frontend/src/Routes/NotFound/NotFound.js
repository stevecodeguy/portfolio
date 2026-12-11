import React from 'react';
import { Link } from 'react-router-dom';

import PageHeader from '../../Components/PageHeader/PageHeader';

export default function NotFound() {
  return (
    <>
      <PageHeader label='error 404' title='Page not found'>
        That page doesn’t exist, or it has moved.
      </PageHeader>
      <section className='section'>
        <div className='container'>
          <div className='btn-row'>
            <Link to='/' className='btn btn--solid'>Home</Link>
            <Link to='/projects' className='btn btn--ghost'>Projects</Link>
          </div>
        </div>
      </section>
    </>
  );
}
