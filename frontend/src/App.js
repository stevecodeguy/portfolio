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
import ProjectsPage from './Routes/Projects/ProjectsPage';
import ProjectDetail from './Routes/Projects/ProjectDetail';
import Skills from './Routes/Skills/Skills';
import Contact from './Routes/Contact/Contact';
import Checks from './Routes/Checks/Checks';
import SignIn from './Routes/SignIn/SignIn';
import NotFound from './Routes/NotFound/NotFound';

import './Routes/pages.css';

// When the page changes, start at the top instead of keeping the old
// scroll position.
function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    document.documentElement.scrollTop = 0;
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <Router>
      <ScrollToTop />
      <Header />
      <main id='main'>
        <Switch>
          <Route exact path='/' component={Home} />
          <Route exact path='/projects' component={ProjectsPage} />
          {/* Removed project: send its old address to the project list.
              Must come before the /project/:slug route below. */}
          <Redirect from='/project/vulcan' to='/projects' />
          <Route path='/project/:slug' component={ProjectDetail} />
          <Route path='/skills' component={Skills} />
          <Route path='/checks' component={Checks} />
          <Route path='/sign-in' component={SignIn} />
          <Route path='/contact' component={Contact} />

          {/* Old addresses from the previous version of the site. */}
          <Redirect from='/tools' to='/skills' />
          <Redirect from='/work' to='/project/grappling' />
          <Redirect from='/blog' to='/' />

          <Route component={NotFound} />
        </Switch>
      </main>
      <Footer />
    </Router>
  );
}
