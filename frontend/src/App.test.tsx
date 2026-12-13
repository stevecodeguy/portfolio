import { render, fireEvent, within, type RenderResult } from '@testing-library/react';

import App from './App';
import { find } from './test-helpers';

// The pretend browser used by these tests can't scroll, so remember which
// section the page asked to scroll to.
let scrolledTo: string[];
beforeEach(() => {
  scrolledTo = [];
  // No server here: requests made when a page opens never get an answer.
  vi.stubGlobal('fetch', () => new Promise(() => {}));
  Element.prototype.scrollIntoView = function scrollIntoView() {
    scrolledTo.push(this.id);
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// The site uses the browser's address to pick a page (React Router), so set
// the address before each test.
function visit(path: string) {
  window.history.pushState({}, '', path);
  return render(<App />);
}

// Every page must have exactly one main heading.
function pageHeading(screen: RenderResult) {
  expect(screen.container.querySelectorAll('h1')).toHaveLength(1);
  return find(screen.container, 'h1');
}

function mainMenu(screen: RenderResult) {
  return find(screen.container, 'nav[aria-label="Main"]');
}

test('home page shows the introduction', () => {
  const screen = visit('/');
  expect(pageHeading(screen)).toHaveTextContent('Practical software, built to last.');
});

test('opening /contact directly shows the contact page', () => {
  const screen = visit('/contact');
  expect(pageHeading(screen)).toHaveTextContent('Get in touch');
});

test('clicking "Contact" in the menu goes to the contact page', () => {
  const screen = visit('/');
  fireEvent.click(within(mainMenu(screen)).getByText('Contact'));
  expect(window.location.pathname).toBe('/contact');
  expect(pageHeading(screen)).toHaveTextContent('Get in touch');
});

test('the Demos page explains each demo and links to its page', () => {
  const screen = visit('/demos');
  expect(pageHeading(screen)).toHaveTextContent('Demos');
  const demos = [...screen.container.querySelectorAll<HTMLElement>('.demo-doc')];
  expect(demos.map((d) => find(d, 'a.btn').getAttribute('href'))).toEqual(['/website-check', '/postgres', '/sign-in']);
  demos.forEach((d) => expect(d.querySelectorAll('ol li').length).toBeGreaterThanOrEqual(3));
  // Old links like /demos#equipment still land on that demo.
  expect(demos.map((d) => d.id)).toEqual(['checks', 'equipment', 'oauth']);
  expect(screen.container.querySelector('#games')).toBeInTheDocument();
});

test('the website checker and the Postgres example have their own pages', () => {
  const checker = visit('/website-check');
  expect(pageHeading(checker)).toHaveTextContent('Check any website');
  expect(checker.getByLabelText('Website to check')).toBeInTheDocument();
  checker.unmount();
  const postgres = visit('/postgres');
  expect(pageHeading(postgres)).toHaveTextContent('Postgres Example');
  expect(postgres.getByLabelText('Check out as')).toBeInTheDocument();
});

test('a bar on every demo page leads to all the others', () => {
  ['/demos', '/website-check', '/postgres', '/sign-in'].forEach((path) => {
    const screen = visit(path);
    const bar = find(screen.container, '.demo-bar');
    const links = within(bar).getAllByRole('link');
    expect(links.map((a) => a.textContent)).toEqual(['All demos', 'Website check', 'Postgres', 'OAuth']);
    expect(find(bar, '[aria-current="page"]')).toHaveAttribute('href', path);
    screen.unmount();
  });
});

test('no two parts of the Demos page share an id, so links jump to the right one', () => {
  const ids = [...visit('/demos').container.querySelectorAll('[id]')].map((el) => el.id);
  expect(new Set(ids).size).toBe(ids.length);
});

test('the menu shows the main pages, and no longer Projects or Live checks', () => {
  const links = within(mainMenu(visit('/'))).getAllByRole('link').map((a) => a.textContent);
  expect(links).toEqual(['Demos', 'Case study', 'AI review', 'Skills', 'Résumé', 'Contact']);
});

test('old addresses go to the Demos page', () => {
  ['/projects', '/work', '/project/pizza', '/project/grappling', '/project/vulcan'].forEach((old) => {
    const screen = visit(old);
    expect(window.location.pathname).toBe('/demos');
    expect(screen.container).not.toHaveTextContent(/pizz|grappling|vulcan/i);
    screen.unmount();
  });
});

test('old links to the website checker keep the website', () => {
  ['/checks?url=github.com', '/demos?url=github.com#checks'].forEach((old) => {
    const screen = visit(old);
    expect(window.location.pathname).toBe('/website-check');
    expect(screen.getByLabelText('Website to check')).toHaveValue('github.com');
    screen.unmount();
  });
});

test('the AI review page shows real bugs, each with a link to the proof', () => {
  const screen = visit('/ai-review');
  expect(pageHeading(screen)).toHaveTextContent('Checking AI code');
  const bugs = screen.container.querySelectorAll('.bug');
  expect(bugs.length).toBeGreaterThanOrEqual(5);
  bugs.forEach((b) => {
    expect(b.querySelector('a[href^="https://github.com/stevecodeguy/portfolio/"]')).not.toBeNull();
  });
});

test('a link to a lower section lands there', () => {
  visit('/demos#games');
  expect(scrolledTo).toEqual(['games']);
});

test('old links to the case study go to its own page', () => {
  ['/project/stevecodeguy', '/demos#site'].forEach((old) => {
    const screen = visit(old);
    expect(window.location.pathname + window.location.hash).toBe('/case-study');
    expect(pageHeading(screen)).toHaveTextContent('How this site is built');
    screen.unmount();
  });
});

test('the home page leads to each demo', () => {
  const cards = [...visit('/').container.querySelectorAll('.demo-card')];
  expect(cards.map((a) => a.getAttribute('href'))).toEqual(['/sign-in', '/website-check', '/postgres']);
});

test('the résumé can be read on the page and downloaded', () => {
  const screen = visit('/resume');
  expect(pageHeading(screen)).toHaveTextContent('Résumé');
  expect(screen.getByTitle('Steve Gilkes’s résumé')).toHaveAttribute('src', '/resume.pdf');
  const download = screen.getByText('Download PDF');
  expect(download).toHaveAttribute('href', '/resume.pdf');
  expect(download).toHaveAttribute('download', 'Steve Gilkes - Software Developer Resume.pdf');
});

test('no page is a dead end: each one offers a next page and a way to get in touch', () => {
  ['/demos', '/website-check', '/postgres', '/case-study', '/ai-review', '/skills', '/resume', '/sign-in'].forEach((path) => {
    const screen = visit(path);
    const links = within(find(screen.container, '.next-step')).getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(links).toHaveLength(2);
    expect(links[0]).not.toBe(path);
    expect(links[1]).toBe('/contact');
    screen.unmount();
  });
});

test('old /tools address goes to the skills page', () => {
  const screen = visit('/tools');
  expect(window.location.pathname).toBe('/skills');
  expect(pageHeading(screen)).toHaveTextContent('Skills');
});

test('unknown address shows the not-found page', () => {
  const screen = visit('/does-not-exist');
  expect(pageHeading(screen)).toHaveTextContent('Page not found');
});

test('home page shows what I can do, each with links to real code', () => {
  const screen = visit('/');
  expect(screen.getByText('Main skills')).toBeInTheDocument();
  const proofLinks = screen.container.querySelectorAll('.capability-proof a');
  expect(proofLinks.length).toBeGreaterThanOrEqual(6);
});

test('the home page shows work experience before the demos', () => {
  const headings = [...visit('/').container.querySelectorAll('h2')].map((h) => h.textContent);
  expect(headings.slice(0, 2)).toEqual(['Work experience', 'Try the demos']);
});

test('the Skills page keeps work skills apart from personal projects', () => {
  const [work, personal] = visit('/skills').container.querySelectorAll('.skill-grid');
  expect(work).toHaveTextContent('PostgreSQL');
  expect(work).not.toHaveTextContent('Odin');
  expect(personal).toHaveTextContent('Odin');
});

test('the games list links to the page with more games', () => {
  const games = find(visit('/demos').container, '.game-list');
  expect(games).toHaveTextContent('Worm Arcade');
  expect(games).toHaveTextContent('JavaStroids');
  expect(games).toHaveTextContent('Javastroids2');
  expect(within(games).getByText('Play more HTML games')).toHaveAttribute(
    'href',
    'https://stevecodeguy.github.io/html-games-arcade/',
  );
});
