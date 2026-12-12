// What I can do for a team, each backed by real work that can be checked.
// Shown on the home page and the skills page.

import type { Link } from './links';

const repo = 'https://github.com/stevecodeguy/portfolio';

const capabilities: { title: string; text: string; proof: Link[] }[] = [
  {
    title: 'Custom web apps in Docker',
    text:
      'I design, build and run web apps end to end, from the screens people use to the server and database behind them. Many of my projects use Next.js and React. I package apps with Docker and run them together with Docker Compose, so they start the same way on a laptop and on a server.',
    proof: [
      { label: 'Try the PostgreSQL demo', url: '/demos#equipment' },
      { label: 'Dockerfile', url: `${repo}/blob/master/Dockerfile` },
      { label: 'Compose file', url: `${repo}/blob/master/deploy/docker-compose.yml` },
    ],
  },
  {
    title: 'CI/CD with GitHub Actions',
    text:
      'Every push is tested, built into images, started and checked, then deployed and confirmed live. If any step fails, nothing reaches the live site.',
    proof: [
      { label: 'Pipeline file', url: `${repo}/blob/master/.github/workflows/deploy.yml` },
      { label: 'Trial run script', url: `${repo}/blob/master/deploy/smoke-test.sh` },
      { label: 'Run the checks yourself', url: '/demos#checks' },
    ],
  },
  {
    title: 'Code review, testing & security',
    text:
      'Automated tests on every change. OAuth 2.0 sign-in with signed JWT sessions, signed webhooks, safe handling of files from strangers, a Go server that runs as a non-root user, a deploy key that can only switch versions, and secrets kept out of git.',
    proof: [
      { label: 'Go tests', url: `${repo}/blob/master/server/mail_test.go` },
      { label: 'Sign in with GitHub (OAuth + JWT)', url: '/sign-in' },
      { label: 'Locked-down deploy script', url: `${repo}/blob/master/deploy/deploy.sh` },
      { label: 'Run the checks yourself', url: '/demos#checks' },
    ],
  },
  {
    title: 'AI-assisted, human-reviewed',
    text:
      'I build with AI coding assistants to move fast, and I treat their output like any pull request: read it, test it, question it. Reviews on this site caught real bugs, like a repeat email overwriting the first one.',
    proof: [
      { label: 'How I check it, with real bugs', url: '/ai-review' },
      { label: 'Example pull request', url: `${repo}/pull/15` },
    ],
  },
  {
    title: 'Linux, every day',
    text:
      'Linux is home for me. I set up and harden Ubuntu servers on DigitalOcean droplets: SSH keys only, a firewall, swap, log limits, Docker, DNS and email records. My own work and gaming machines run CachyOS, an Arch-based Linux.',
    proof: [
      { label: 'Server notes', url: `${repo}/blob/master/deploy/README.md` },
    ],
  },
  {
    title: 'Working with people & docs',
    text:
      'I start by learning how people work today, and I write documentation in plain language so others can run and fix what I build without me.',
    proof: [
      { label: 'Deploy guide', url: `${repo}/blob/master/deploy/README.md` },
    ],
  },
];

export default capabilities;
