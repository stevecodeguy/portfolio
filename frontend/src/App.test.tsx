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

test('the Demos page has the equipment board, the checker, the sign-in demo and the games', () => {
  const screen = visit('/demos');
  expect(pageHeading(screen)).toHaveTextContent('Don’t take my word for it');
  const { container } = screen;
  expect(within(find(container, '#equipment')).getByLabelText('Check out as')).toBeInTheDocument();
  expect(within(find(container, '#checks')).getByLabelText('Website to check')).toBeInTheDocument();
  expect(within(find(container, '#oauth')).getByText('Try the sign-in')).toHaveAttribute('href', '/sign-in');
  expect(container.querySelector('#games')).toBeInTheDocument();
});

test('a bar that stays on screen names every demo and leads to each one', () => {
  const { container } = visit('/demos#equipment');
  const links = within(find(container, '#demo-bar')).getAllByRole('link');
  expect(links.map((a) => a.textContent)).toEqual(['Website check', 'Equipment', 'Sign-in', 'Games']);
  // The bar lists the demos in the same order as the page does.
  const onPage = [...container.querySelectorAll('section[id]')].map((s) => s.id).filter((id) => id !== 'queries');
  expect(links.map((a) => a.getAttribute('href')?.split('#')[1])).toEqual(onPage);
  links.forEach((a) => {
    const id = a.getAttribute('href')?.split('#')[1];
    expect(container.querySelector(`section#${id}`)).not.toBeNull();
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
  expect(cards.map((a) => a.getAttribute('href'))).toEqual(['/demos#checks', '/demos#equipment', '/sign-in']);
});

test('the résumé can be read on the page and downloaded', () => {
  const screen = visit('/resume');
  expect(pageHeading(screen)).toHaveTextContent('Résumé');
  expect(screen.getByTitle('Steve Gilkes’s résumé')).toHaveAttribute('src', '/resume.pdf');
  const download = screen.getByText('Download PDF');
  expect(download).toHaveAttribute('href', '/resume.pdf');
  expect(download).toHaveAttribute('download', 'Steve-Gilkes-Resume.pdf');
});

test('no page is a dead end: each one offers a next page and a way to get in touch', () => {
  ['/demos', '/case-study', '/ai-review', '/skills', '/resume', '/sign-in'].forEach((path) => {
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
