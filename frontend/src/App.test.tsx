import { render, fireEvent, waitFor, within, type RenderResult } from '@testing-library/react';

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
  expect(pageHeading(screen)).toHaveTextContent(/practical software/i);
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

test('the Demos page has the equipment board, the checker, the sign-in demo, the case study and the games', () => {
  const screen = visit('/demos');
  expect(pageHeading(screen)).toHaveTextContent('Don’t take my word for it');
  const { container } = screen;
  expect(within(find(container, '#equipment')).getByLabelText('Check out as')).toBeInTheDocument();
  expect(within(find(container, '#checks')).getByLabelText('Website to check')).toBeInTheDocument();
  expect(within(find(container, '#oauth')).getByText('Try the sign-in')).toHaveAttribute('href', '/sign-in');
  expect(container.querySelector('#site')).toHaveTextContent('stevecodeguy.com');
  expect(container.querySelector('#site')).toHaveTextContent('How it was built');
  expect(container.querySelector('#games')).toBeInTheDocument();
});

test('no two parts of the Demos page share an id, so links jump to the right one', () => {
  const ids = [...visit('/demos').container.querySelectorAll('[id]')].map((el) => el.id);
  expect(new Set(ids).size).toBe(ids.length);
});

test('the menu shows Demos and AI review, and no longer Projects or Live checks', () => {
  const links = within(mainMenu(visit('/'))).getAllByRole('link').map((a) => a.textContent);
  expect(links).toEqual(['Demos', 'AI review', 'Skills', 'Contact']);
});

test('old addresses go to the Demos page', () => {
  ['/projects', '/work', '/project/pizza', '/project/grappling', '/project/vulcan', '/checks'].forEach((old) => {
    const screen = visit(old);
    expect(window.location.pathname).toBe('/demos');
    expect(screen.container).not.toHaveTextContent(/pizz|grappling|vulcan/i);
    screen.unmount();
  });
});

test('a shared /checks?url= link keeps its website', () => {
  const screen = visit('/checks?url=github.com');
  expect(window.location.pathname).toBe('/demos');
  expect(screen.getByLabelText('Website to check')).toHaveValue('github.com');
  expect(scrolledTo).toEqual(['checks']);
});

test('the AI review page shows real problems, each with a link to the proof', () => {
  const screen = visit('/ai-review');
  expect(pageHeading(screen)).toHaveTextContent('How I check AI-written code');
  const findings = screen.container.querySelectorAll('.finding');
  expect(findings.length).toBeGreaterThanOrEqual(5);
  findings.forEach((f) => {
    expect(f.querySelector('a[href^="https://github.com/stevecodeguy/portfolio/"]')).not.toBeNull();
  });
});

test('a link to a lower section still lands there after the equipment list loads', async () => {
  vi.stubGlobal('fetch', async () => ({ json: async () => ({ items: [], crews: [] }) }));
  visit('/demos#games');
  expect(scrolledTo).toEqual(['games']);
  await waitFor(() => expect(scrolledTo).toEqual(['games', 'games']));
});

test('the old case study address jumps to that section', () => {
  visit('/project/stevecodeguy');
  expect(window.location.pathname + window.location.hash).toBe('/demos#site');
  expect(scrolledTo).toEqual(['site']);
});

test('old /tools address goes to the skills page', () => {
  const screen = visit('/tools');
  expect(window.location.pathname).toBe('/skills');
  expect(pageHeading(screen)).toHaveTextContent('Tools I use');
});

test('unknown address shows the not-found page', () => {
  const screen = visit('/does-not-exist');
  expect(pageHeading(screen)).toHaveTextContent('Page not found');
});

test('home page shows what I can do, each with links to real code', () => {
  const screen = visit('/');
  expect(screen.getByText('What I can do for your team')).toBeInTheDocument();
  const proofLinks = screen.container.querySelectorAll('.capability-proof a');
  expect(proofLinks.length).toBeGreaterThanOrEqual(6);
});

test('the games list links to the HTML demos on GitHub', () => {
  const games = find(visit('/demos').container, '.game-list');
  expect(games).toHaveTextContent('Worm Arcade');
  expect(games).toHaveTextContent('JavaStroids');
  expect(within(games).getByText('More HTML demos on GitHub')).toHaveAttribute(
    'href',
    'https://github.com/stevecodeguy/html-games-arcade',
  );
});
