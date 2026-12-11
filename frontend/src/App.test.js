import React from 'react';
import { render, fireEvent } from '@testing-library/react';
import App from './App';

// App looks up the element with id="root" when it starts (to close the menu
// on outside clicks), just like in public/index.html. Give it one to use.
function renderApp() {
  const root = document.createElement('div');
  root.id = 'root';
  document.body.appendChild(root);
  return render(<App />, { container: root });
}

// The site uses the browser's address to pick a page (React Router), so set
// the address before each test.
function visit(path) {
  window.history.pushState({}, '', path);
}

afterEach(() => {
  document.body.innerHTML = '';
});

test('home page shows the introduction', () => {
  visit('/');
  const { getByText } = renderApp();
  expect(getByText('Hi there!')).toBeInTheDocument();
});

// "Reach Out" is both the contact page's heading and a menu section title,
// so the checks below look for it as a page heading (h1) only.

test('opening /contact directly shows the contact page', () => {
  visit('/contact');
  const { getByText, queryByText } = renderApp();
  expect(getByText('Reach Out', { selector: 'h1' })).toBeInTheDocument();
  expect(queryByText('Hi there!')).not.toBeInTheDocument();
});

test('clicking "Contact Me" in the menu goes to the contact page', () => {
  visit('/');
  const { getByText } = renderApp();
  fireEvent.click(getByText('Contact Me'));
  expect(window.location.pathname).toBe('/contact');
  expect(getByText('Reach Out', { selector: 'h1' })).toBeInTheDocument();
});
