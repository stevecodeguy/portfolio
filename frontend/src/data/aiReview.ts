// The "AI review" page. Only list bugs that really happened, with a link to
// the code or pull request. Keep it short: one or two sentences each.

import type { Link } from './links';

const repo = 'https://github.com/stevecodeguy/portfolio';

export const steps: string[] = [
  'I ask for a plan before any big change.',
  'Each change gets its own pull request.',
  'Bug fixes start with a test that fails.',
  'Every build starts the real app in Docker and tests it.',
  'I ask how the code could be attacked, then try it on a local copy.',
  'Nothing goes live until I approve it.',
];

type Bug = { title: string; problem: string; fix: string; links: Link[] };

export const bugs: Bug[] = [
  {
    title: 'Two slow uploads could hold up email',
    problem: 'The server worked on up to two emails at the same time, and a slow upload counted as one. A stranger could keep both spots busy.',
    fix: 'An email only takes a spot after it has uploaded and its signature is checked.',
    links: [
      { label: 'Test', url: `${repo}/blob/master/server/mail_abuse_test.go` },
      { label: 'Pull request', url: `${repo}/pull/25` },
    ],
  },
  {
    title: 'A stolen deploy key could take over the server',
    problem: 'The deploy script accepted a new Docker setup from anyone with the key.',
    fix: 'It refuses any setup that doesn’t match the one on the server.',
    links: [
      { label: 'Script', url: `${repo}/blob/master/deploy/deploy.sh` },
      { label: 'Test', url: `${repo}/blob/master/deploy/deploy-test.sh` },
    ],
  },
  {
    title: 'The website checker failed every certificate',
    problem: 'The Docker image was missing the list of trusted certificate issuers.',
    fix: 'Added the list, and a test for it.',
    links: [{ label: 'Dockerfile', url: `${repo}/blob/master/Dockerfile` }],
  },
  {
    title: 'Sign-in tokens worked in the wrong format',
    problem: 'The server accepted a token without “Bearer” in front of it.',
    fix: 'It only accepts the standard format.',
    links: [{ label: 'Test', url: `${repo}/blob/master/server/auth_test.go` }],
  },
  {
    title: 'One bad attachment lost the rest',
    problem: 'If one attachment in an email couldn’t be read, none were saved.',
    fix: 'The bad one is skipped and the rest are saved.',
    links: [
      { label: 'Test', url: `${repo}/blob/master/server/attachments_test.go` },
      { label: 'Pull request', url: `${repo}/pull/15` },
    ],
  },
];
