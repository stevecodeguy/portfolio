import React from 'react';
import { render, fireEvent, within } from '@testing-library/react';
import App from './App';

// The site uses the browser's address to pick a page (React Router), so set
// the address before each test.
function visit(path) {
  window.history.pushState({}, '', path);
  return render(<App />);
}

// The installed testing library is too old to search by heading level or
// by name, so these two helpers look the elements up directly.
function pageHeading(screen) {
  const headings = screen.container.querySelectorAll('h1');
  expect(headings).toHaveLength(1);
  return headings[0];
}

function mainMenu(screen) {
  return screen.container.querySelector('nav[aria-label="Main"]');
}

test('home page shows the introduction', () => {
  const screen = visit('/');
  expect(pageHeading(screen)).toHaveTextContent(/practical software/i);
  expect(screen.getByText('Hi there!')).toBeInTheDocument();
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

test('old project address /project/pizza still works', () => {
  const screen = visit('/project/pizza');
  expect(pageHeading(screen)).toHaveTextContent('Pizzeria Web Store');
  expect(screen.getByText('Code').closest('a')).toHaveAttribute(
    'href',
    'https://github.com/stevecodeguy/Pizzeria',
  );
});

test('every project card has at least one outside link', () => {
  const screen = visit('/projects');
  const cards = screen.getAllByRole('article');
  expect(cards.length).toBeGreaterThan(0);
  cards.forEach((card) => {
    const outside = within(card)
      .getAllByRole('link')
      .filter((a) => a.getAttribute('href').startsWith('https://'));
    expect(outside.length).toBeGreaterThan(0);
  });
});

test('old /tools address goes to the skills page', () => {
  const screen = visit('/tools');
  expect(window.location.pathname).toBe('/skills');
  expect(pageHeading(screen)).toHaveTextContent('Tools I use');
});

test('unknown project shows the not-found page', () => {
  const screen = visit('/project/does-not-exist');
  expect(pageHeading(screen)).toHaveTextContent('Page not found');
});

test('home page shows what I can do, each with links to real code', () => {
  const screen = visit('/');
  expect(screen.getByText('What I can do for your team')).toBeInTheDocument();
  const proofLinks = screen.container.querySelectorAll('.capability-proof a');
  expect(proofLinks.length).toBeGreaterThanOrEqual(6);
});

test('games sit in their own short list, not among the project cards', () => {
  const screen = visit('/projects');
  const cards = screen.container.querySelectorAll('.project-card');
  cards.forEach((card) => {
    expect(card).not.toHaveTextContent(/arcade|javastroids/i);
  });
  const games = screen.container.querySelector('.game-list');
  expect(games).toHaveTextContent('Worm Arcade');
  expect(games).toHaveTextContent('JavaStroids');
  expect(within(games).getByText('More HTML demos on GitHub')).toHaveAttribute(
    'href',
    'https://github.com/stevecodeguy/html-games-arcade',
  );
});

test('Vulcan is gone and its old address goes to the project list', () => {
  const screen = visit('/project/vulcan');
  expect(window.location.pathname).toBe('/projects');
  expect(screen.queryByText(/vulcan/i)).not.toBeInTheDocument();
});
