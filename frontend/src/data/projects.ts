// This site's own case study (its own page, with a short version on the home
// page), and the list of games on the Demos page.

import type { Link } from './links';

const repo = 'https://github.com/stevecodeguy/portfolio';

type Site = {
  name: string;
  summary: string;
  highlights: string[]; // the main points, also shown on the home page
  moreHighlights: string[]; // the rest, only on the case study page
  caseStudy: { heading: string; text: string }[];
  tags: string[];
  links: Link[];
};

export const site: Site = {
  name: 'stevecodeguy.com',
  summary:
    'A React front end, a Go back end and a PostgreSQL database. It runs in Docker on a self-managed Ubuntu Linux server.',
  highlights: [
    'GitHub Actions tests, builds and deploys it',
    'Custom Go code receives email and saves the attachments',
    'SSH keys only, a firewall, and no secrets in git',
  ],
  moreHighlights: [
    'Equipment demo on PostgreSQL, with a trigger that saves every change',
    'Sign in with GitHub, using OAuth 2.0 and JWT',
    'Website checker',
    'Built with Claude Code',
  ],
  // AI-written code has its own page: see data/aiReview.ts.
  caseStudy: [
    {
      heading: 'Deploys',
      text: 'GitHub runs the tests, builds the Docker images, then starts the whole app and tests it. If that passes, the server pulls the new version.',
    },
    {
      heading: 'Security',
      text:
        'Email comes in through a public web address, so anyone could try to send fake mail to it. Each real email carries a secret code that only the server and the email provider know. Anything without it is thrown away. Attachment names are cleaned so files can’t be saved outside their folder. The server program has no admin rights, and GitHub can only use its login to deploy the site.',
    },
  ],
  tags: ['Go', 'PostgreSQL', 'Docker', 'GitHub Actions', 'Ubuntu Linux', 'Caddy', 'React', 'TypeScript'],
  links: [
    { label: 'Code', url: repo },
    { label: 'Pipeline', url: `${repo}/blob/master/.github/workflows/deploy.yml` },
    { label: 'Example PR', url: `${repo}/pull/15` },
  ],
};

// One line each. Only add a "Play" link if the game is really online.
export const games: { slug: string; name: string; summary: string; links: Link[] }[] = [
  {
    slug: 'worm-arcade',
    name: 'Worm Arcade',
    summary: 'Four small browser games.',
    links: [
      { label: 'Play', url: 'https://stevecodeguy.github.io/gummy-games-arcade/' },
      { label: 'Code', url: 'https://github.com/stevecodeguy/gummy-games-arcade' },
    ],
  },
  {
    slug: 'javastroids',
    name: 'JavaStroids',
    summary: 'My first game, a space shooter like Asteroids, made while going through BCIT. Needs a keyboard.',
    links: [
      { label: 'Play', url: 'https://stevecodeguy.github.io/JavaStroids/' },
      { label: 'Code', url: 'https://github.com/stevecodeguy/JavaStroids' },
    ],
  },
  {
    slug: 'javastroids2',
    name: 'Javastroids2',
    summary: 'JavaStroids, reworked with AI for mobile play and code cleanup.',
    links: [
      { label: 'Play', url: 'https://stevecodeguy.github.io/javastroids2/' },
      { label: 'Code', url: 'https://github.com/stevecodeguy/javastroids2' },
    ],
  },
];

// A page with more playable games; linked under the Games list.
export const moreDemos: Link = {
  label: 'Play more HTML games',
  url: 'https://stevecodeguy.github.io/html-games-arcade/',
};
