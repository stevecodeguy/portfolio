// What I can do for a team, each backed by real work that can be checked.
// Shown on the home page. Keep each card to a sentence or two and at most
// two links: long cards get skipped.

import type { Link } from './links';

const repo = 'https://github.com/stevecodeguy/portfolio';

const capabilities: { title: string; text: string; proof: Link[] }[] = [
  {
    title: 'Custom web apps in Docker',
    text:
      'I design, build and run web apps end to end, from the screens people use to the server and database behind them. Many of my projects use Next.js and React.',
    proof: [
      { label: 'PostgreSQL demo', url: '/demos#equipment' },
      { label: 'Compose file', url: `${repo}/blob/master/deploy/docker-compose.yml` },
    ],
  },
  {
    title: 'AI-assisted, human-reviewed',
    text:
      'I build with AI coding assistants to move fast, and I treat their output like any pull request: read it, test it, question it.',
    proof: [{ label: 'Real bugs the checks found', url: '/ai-review' }],
  },
  {
    title: 'CI/CD with GitHub Actions',
    text:
      'Every push is tested, built into images, started and checked, then deployed and confirmed live. If any step fails, nothing reaches the live site.',
    proof: [
      { label: 'Pipeline file', url: `${repo}/blob/master/.github/workflows/deploy.yml` },
      { label: 'Trial run script', url: `${repo}/blob/master/deploy/smoke-test.sh` },
    ],
  },
  {
    title: 'Testing & security',
    text:
      'Automated tests on every change, OAuth 2.0 sign-in with signed JWT sessions, signed webhooks, and secrets kept out of git.',
    proof: [
      { label: 'Go tests', url: `${repo}/blob/master/server/mail_test.go` },
      { label: 'Deploy key lock', url: `${repo}/blob/master/deploy/deploy.sh` },
    ],
  },
  {
    title: 'Linux, every day',
    text:
      'I set up and harden Ubuntu servers on DigitalOcean: SSH keys only, a firewall, Docker, DNS and email records. My own machines run CachyOS, an Arch-based Linux.',
    proof: [{ label: 'Server notes', url: `${repo}/blob/master/deploy/README.md` }],
  },
  {
    title: 'Working with people & docs',
    text:
      'I start by learning how people work today, and I write documentation in plain language so others can run and fix what I build without me.',
    proof: [{ label: 'Deploy guide', url: `${repo}/blob/master/deploy/README.md` }],
  },
];

export default capabilities;
