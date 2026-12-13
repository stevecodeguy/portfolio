// The Demos page: what each demo is and how to use it. Keep the steps in line
// with the buttons on the demo's own page.

export type Demo = {
  id: string; // links like /demos#checks open the page at that demo
  tag: string;
  title: string;
  text: string;
  steps: string[];
  note?: string;
  to: string;
  action: string;
};

export const demos: Demo[] = [
  {
    id: 'checks',
    tag: 'Go',
    title: 'Check any website',
    text: 'Checks a website’s HTTPS, certificate and security settings.',
    steps: [
      'Type in a website, like github.com.',
      'Click “Run checks”.',
      'Each check says PASS or FAIL, what it expected, and what it got.',
    ],
    note: 'Use stevecodeguy.com to test this site’s back end too.',
    to: '/website-check',
    action: 'Check a site',
  },
  {
    id: 'equipment',
    tag: 'PostgreSQL',
    title: 'Postgres Example',
    text: 'A list of made-up paving equipment in a database. Every click shows the SQL it ran.',
    steps: [
      'Pick a crew next to “Check out as”.',
      'Click “Check out” or “Return” on a machine.',
      'Read the SQL in the box above the list.',
      'Click “Show history” to see every change, saved by a trigger.',
    ],
    note: 'Click “Reset the demo” to start over.',
    to: '/postgres',
    action: 'Open the list',
  },
  {
    id: 'oauth',
    tag: 'OAuth 2.0 + JWT',
    title: 'Sign in with GitHub (OAuth)',
    text: 'Signs you in with your GitHub account and shows what’s in your session token.',
    steps: [
      'Click “Sign in with GitHub”.',
      'Approve it on GitHub.',
      'Read your session token, then click “Sign out”.',
    ],
    note: 'You need a GitHub account.',
    to: '/sign-in',
    action: 'Try the sign-in',
  },
];
