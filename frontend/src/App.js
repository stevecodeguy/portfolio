import React, { useEffect } from 'react';
import {
  BrowserRouter as Router,
  Switch,
  Route,
  Redirect,
  useLocation,
} from 'react-router-dom';

import Header from './Components/Header/Header';
import Footer from './Components/Footer/Footer';
import Home from './Routes/Home/Home';
import Skills from './Routes/Skills/Skills';
import Contact from './Routes/Contact/Contact';
import Demos from './Routes/Demos/Demos';
import AiReview from './Routes/AiReview/AiReview';
import SignIn from './Routes/SignIn/SignIn';
import NotFound from './Routes/NotFound/NotFound';

import './Routes/pages.css';

// When the page changes, start at the top instead of keeping the old
// scroll position. An address like /demos#site goes to that section.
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

export default function App() {
  return (
    <Router>
      <ScrollToPlace />
      <Header />
      <main id='main'>
        <Switch>
          <Route exact path='/' component={Home} />
          <Route path='/demos' component={Demos} />
          <Route path='/ai-review' component={AiReview} />
          <Route path='/skills' component={Skills} />
          <Route path='/sign-in' component={SignIn} />
          <Route path='/contact' component={Contact} />

          {/* Old addresses from the previous version of the site. */}
          <Redirect from='/tools' to='/skills' />
          <Redirect from='/work' to='/demos' />
          <Redirect from='/projects' to='/demos' />
          <Redirect from='/project/stevecodeguy' to='/demos#site' />
          <Redirect from='/project' to='/demos' />
          {/* Keep the "?url=..." part, so shared check links still work. */}
          <Route
            path='/checks'
            render={({ location }) => <Redirect to={{ pathname: '/demos', search: location.search, hash: '#checks' }} />}
          />
          <Redirect from='/blog' to='/' />

          <Route component={NotFound} />
        </Switch>
      </main>
      <Footer />
    </Router>
  );
}
