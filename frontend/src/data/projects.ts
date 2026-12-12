// What the Demos page shows besides the interactive demos: this site's own
// case study, and the list of games.

import type { Link } from './links';

const repo = 'https://github.com/stevecodeguy/portfolio';

type Site = {
  name: string;
  summary: string;
  highlights: string[];
  caseStudy: { heading: string; text: string }[];
  tags: string[];
  links: Link[];
};

export const site: Site = {
  name: 'stevecodeguy.com',
  summary:
    'This site, built and run like a small production app: a React front end and a Go back end, each in its own Docker container on a hardened Linux server. Every push to GitHub is tested, built, deployed and checked on the live site automatically.',
  highlights: [
    'GitHub Actions pipeline: tests, Docker images, trial run, deploy, live version check',
    'Go webhook that receives email, checks its signature, and saves attachments safely',
    'Equipment check-out demo on PostgreSQL, showing the SQL behind every click',
    'Sign in with GitHub: OAuth 2.0 with PKCE and a signed JWT session, standard library only',
    'Demos page that checks this site, or any website, from your browser',
    'Server hardening: SSH keys only, firewall, Go server runs as a non-root user, secrets kept out of git',
    'Built with an AI coding assistant; every change reviewed and covered by tests',
  ],
  // Longer write-up, shown under the summary.
  caseStudy: [
    {
      heading: 'The goal',
      text:
        'Bring back my own domain with working email and a website, and run it the way a team would run a real internal tool: repeatable, tested and easy to hand over.',
    },
    {
      heading: 'Build or buy',
      text:
        'Sending and receiving email reliably is hard, and cheap to buy, so I pay a hosted email service for it. The part no service gave me, my own code handling incoming mail, I built: a small Go webhook written with only Go’s standard library. Buy the commodity, build the part that is yours.',
    },
    {
      heading: 'How it ships',
      text:
        'A push to GitHub runs the Go and React tests, builds two Docker images, starts them with a real PostgreSQL database, checks equipment out and back in, and sends a signed test email through them. Only if all of that passes are the images published and the server told to update. The pipeline then checks that the live site reports the new version.',
    },
    {
      heading: 'Security choices',
      text:
        'The webhook only accepts requests signed with a shared secret (HMAC). Attachment names from strangers are cleaned so they cannot escape their folder. No single address can tie up the webhook by holding uploads open. The Go server runs as a non-root user in a nearly empty image. The deploy key can only run one script, which can switch to a published version but refuses any change to the server’s Docker setup.',
    },
    {
      heading: 'Reviewing AI-written code',
      text:
        'Review of the attachment feature caught three real problems before release: a repeated email overwrote the first copy, one bad attachment dropped all the others, and there was no limit on how many large emails could be handled at once. Each got a fix and a test.',
    },
  ],
  tags: ['Go', 'PostgreSQL', 'Docker', 'GitHub Actions', 'Linux', 'Caddy', 'React', 'TypeScript'],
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
    summary: 'Four small browser games around one theme.',
    links: [
      { label: 'Play', url: 'https://stevecodeguy.github.io/gummy-games-arcade/' },
      { label: 'Code', url: 'https://github.com/stevecodeguy/gummy-games-arcade' },
    ],
  },
  {
    slug: 'javastroids',
    name: 'JavaStroids',
    summary: 'My first game: an Asteroids-style shooter on HTML Canvas.',
    links: [{ label: 'Code', url: 'https://github.com/stevecodeguy/JavaStroids' }],
  },
];

// More browser demos live on GitHub; linked under the Games list.
export const moreDemos: Link = {
  label: 'More HTML demos on GitHub',
  url: 'https://github.com/stevecodeguy/html-games-arcade',
};
