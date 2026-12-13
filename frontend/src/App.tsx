import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router';

import Header from './Components/Header/Header';
import Footer from './Components/Footer/Footer';
import Home from './Routes/Home/Home';
import Skills from './Routes/Skills/Skills';
import Contact from './Routes/Contact/Contact';
import CaseStudy from './Routes/CaseStudy/CaseStudy';
import Demos from './Routes/Demos/Demos';
import AiReview from './Routes/AiReview/AiReview';
import Resume from './Routes/Resume/Resume';
import SignIn from './Routes/SignIn/SignIn';
import WebsiteCheck from './Routes/WebsiteCheck/WebsiteCheck';
import Postgres from './Routes/Postgres/Postgres';
import NotFound from './Routes/NotFound/NotFound';

import './Routes/pages.css';

// When the page changes, start at the top instead of keeping the old
// scroll position. An address like /demos#games goes to that section.
function ScrollToPlace() {
  const { pathname, hash, key } = useLocation();
  useEffect(() => {
    document.documentElement.scrollTop = 0;
  }, [pathname]);
  // "key" changes on every click, so clicking the same link twice works.
  useEffect(() => {
    const section = hash && document.getElementById(hash.slice(1));
    if (section) section.scrollIntoView();
  }, [pathname, hash, key]);
  return null;
}

// Old /checks?url=... links: keep the website that was typed in.
function OldChecksLink() {
  const { search } = useLocation();
  return <Navigate replace to={`/website-check${search}`} />;
}

export default function App() {
  return (
    <BrowserRouter>
      <ScrollToPlace />
      <Header />
      <main id='main'>
        <Routes>
          <Route path='/' element={<Home />} />
          <Route path='/demos' element={<Demos />} />
          <Route path='/website-check' element={<WebsiteCheck />} />
          <Route path='/postgres' element={<Postgres />} />
          <Route path='/case-study' element={<CaseStudy />} />
          <Route path='/ai-review' element={<AiReview />} />
          <Route path='/skills' element={<Skills />} />
          <Route path='/resume' element={<Resume />} />
          <Route path='/sign-in' element={<SignIn />} />
          <Route path='/contact' element={<Contact />} />

          {/* Old addresses from the previous version of the site. */}
          <Route path='/tools' element={<Navigate replace to='/skills' />} />
          <Route path='/work' element={<Navigate replace to='/demos' />} />
          <Route path='/projects' element={<Navigate replace to='/demos' />} />
          <Route path='/project/stevecodeguy' element={<Navigate replace to='/case-study' />} />
          <Route path='/project/*' element={<Navigate replace to='/demos' />} />
          <Route path='/checks' element={<OldChecksLink />} />
          <Route path='/blog/*' element={<Navigate replace to='/' />} />

          <Route path='*' element={<NotFound />} />
        </Routes>
      </main>
      <Footer />
    </BrowserRouter>
  );
}
