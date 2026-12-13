// What I can do for a team, each backed by real work that can be checked.
// Shown on the home page. Keep each card to one or two short sentences and
// at most two links.

import type { Link } from './links';

const repo = 'https://github.com/stevecodeguy/portfolio';

const capabilities: { title: string; text: string; proof: Link[] }[] = [
  {
    title: 'Web apps in Docker',
    text: 'Front end, back end and database, usually with React, Next.js, Postgres and NGINX.',
    proof: [
      { label: 'PostgreSQL demo', url: '/postgres' },
      { label: 'Compose file', url: `${repo}/blob/master/deploy/docker-compose.yml` },
    ],
  },
  {
    title: 'AI coding',
    text: 'Claude Code speeds up the work. Its code gets the same tests and review as any other code.',
    proof: [{ label: 'Checking AI code', url: '/ai-review' }],
  },
  {
    title: 'CI/CD with GitHub Actions',
    text: 'Each change is tested, built and deployed automatically. If a test fails, it doesn’t go live.',
    proof: [
      { label: 'Pipeline file', url: `${repo}/blob/master/.github/workflows/deploy.yml` },
      { label: 'Smoke test', url: `${repo}/blob/master/deploy/smoke-test.sh` },
    ],
  },
  {
    title: 'Testing and security',
    text: 'Automated tests, OAuth 2.0 sign-in, JWT sessions and signed webhooks.',
    proof: [
      { label: 'Go tests', url: `${repo}/blob/master/server/mail_test.go` },
      { label: 'Deploy script', url: `${repo}/blob/master/deploy/deploy.sh` },
    ],
  },
  {
    title: 'Linux',
    text: 'Ubuntu server setup and security. CachyOS is my daily driver.',
    proof: [{ label: 'Server notes', url: `${repo}/blob/master/deploy/README.md` }],
  },
  {
    title: 'Training and docs',
    text: 'Finding out what people need, training them on the tool, and writing the guides.',
    proof: [{ label: 'Deploy guide', url: `${repo}/blob/master/deploy/README.md` }],
  },
];

export default capabilities;
