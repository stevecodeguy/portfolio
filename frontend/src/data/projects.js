// Every project shown on the site. Edit here to add, remove or reword one.
//
// category: 'work' projects get a full card; 'game' projects get one line
// in the Games list.
//
// links: only add a "Live" or "Play" link if the site is really up. The old
// live sites (the pizzeria and the grappling club) are gone, so those
// projects link to their code only.

import grappling from '../Visual/ProjectImages/ChilliwackGrapplingMedium.jpg';
import pizza from '../Visual/ProjectImages/PizzaMedium.jpg';

const repo = 'https://github.com/stevecodeguy/portfolio';

const projects = [
  {
    slug: 'stevecodeguy',
    category: 'work',
    name: 'stevecodeguy.com',
    year: '2026',
    featured: true,
    summary:
      'This site, built and run like a small production app: a React front end and a Go back end, each in its own Docker container on a hardened Linux server. Every push to GitHub is tested, built, deployed and checked on the live site automatically.',
    highlights: [
      'GitHub Actions pipeline: tests, Docker images, trial run, deploy, live version check',
      'Go webhook that receives email, checks its signature, and saves attachments safely',
      'Sign in with GitHub: OAuth 2.0 with PKCE and a signed JWT session, standard library only',
      'Live checks page that tests this site, or any website, from your browser',
      'Server hardening: SSH keys only, firewall, non-root containers, secrets kept out of git',
      'Built with an AI coding assistant; every change reviewed and covered by tests',
    ],
    // Longer write-up shown on this project's own page.
    caseStudy: [
      {
        heading: 'The goal',
        text:
          'Bring back my own domain with working email and a website, and run it the way a team would run a real internal tool: repeatable, tested and easy to hand over.',
      },
      {
        heading: 'Build or buy',
        text:
          'Sending and receiving email reliably is hard, and cheap to buy, so I pay a hosted email service for it. The part no service gave me, my own code handling incoming mail, I built: a small Go webhook with no outside libraries. Buy the commodity, build the part that is yours.',
      },
      {
        heading: 'How it ships',
        text:
          'A push to GitHub runs the Go and React tests, builds two Docker images, starts them and sends a signed test email through them. Only if all of that passes are the images published and the server told to update. The pipeline then checks that the live site reports the new version.',
      },
      {
        heading: 'Security choices',
        text:
          'The webhook only accepts requests signed with a shared secret (HMAC). Attachment names from strangers are cleaned so they cannot escape their folder. Containers run as a non-root user. The deploy key can only run one script, and that script only accepts a 40-character version id.',
      },
      {
        heading: 'Reviewing AI-written code',
        text:
          'Review of the attachment feature caught three real problems before release: a repeated email overwrote the first copy, one bad attachment dropped all the others, and there was no limit on how many large emails could be handled at once. Each got a fix and a test.',
      },
    ],
    tags: ['Go', 'Docker', 'GitHub Actions', 'Linux', 'Caddy', 'React'],
    links: [
      { label: 'Code', url: repo },
      { label: 'Pipeline', url: `${repo}/blob/master/.github/workflows/deploy.yml` },
      { label: 'Example PR', url: `${repo}/pull/15` },
    ],
  },
  {
    slug: 'grappling',
    category: 'work',
    name: 'Chilliwack Submission Grappling Club',
    year: '2020',
    image: grappling,
    summary:
      'Website for a local martial arts club, replacing its Wix site. Built in React around what new students need: class times, prices, and directions that show exactly where the entrance is.',
    tags: ['React', 'CSS', 'Client work'],
    links: [{ label: 'Code', url: 'https://github.com/stevecodeguy/chilliwack_grappling' }],
  },
  {
    slug: 'pizza',
    category: 'work',
    name: 'Pizzeria Web Store',
    year: '2019',
    image: pizza,
    summary:
      'Team project: an online store for a pizzeria on WordPress and WooCommerce, with ordering, user accounts, Google Maps and the WordPress REST API. My part was the custom pizza builder, which draws each topping on the pizza as you choose it.',
    tags: ['WordPress', 'WooCommerce', 'JavaScript', 'REST API', 'Team project'],
    links: [{ label: 'Code', url: 'https://github.com/stevecodeguy/Pizzeria' }],
  },
  {
    slug: 'worm-arcade',
    category: 'game',
    name: 'Worm Arcade',
    year: '2026',
    summary: 'Four small browser games around one theme.',
    tags: ['JavaScript', 'HTML Canvas'],
    links: [
      { label: 'Play', url: 'https://stevecodeguy.github.io/gummy-games-arcade/' },
      { label: 'Code', url: 'https://github.com/stevecodeguy/gummy-games-arcade' },
    ],
  },
  {
    slug: 'javastroids',
    category: 'game',
    name: 'JavaStroids',
    year: '2019',
    summary: 'My first game: an Asteroids-style shooter on HTML Canvas.',
    tags: ['JavaScript', 'HTML Canvas'],
    links: [{ label: 'Code', url: 'https://github.com/stevecodeguy/JavaStroids' }],
  },
];

// More browser demos live on GitHub; linked under the Games list.
export const moreDemos = {
  label: 'More HTML demos on GitHub',
  url: 'https://github.com/stevecodeguy/html-games-arcade',
};

export const workProjects = projects.filter((p) => p.category === 'work');
export const games = projects.filter((p) => p.category === 'game');

export default projects;
