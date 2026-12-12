// The "AI review" page: how AI-written code is checked on this project, and
// real problems the checks found. Only list things that really happened, with
// a link to the code or pull request that shows it.

import type { Link } from './links';

const repo = 'https://github.com/stevecodeguy/portfolio';

export const steps: { title: string; text: string }[] = [
  {
    title: 'Agree on the plan first',
    text: 'For anything big, I ask for options and trade-offs before any code. It is much cheaper to change a plan than a finished feature.',
  },
  {
    title: 'Keep each change small',
    text: 'Each feature gets its own branch and pull request, with a plain-language note of what changed and how it was tested.',
  },
  {
    title: 'Make sure a test can fail',
    text: 'For a bug, the test comes first and has to fail on the old code. A test that has never failed proves very little.',
  },
  {
    title: 'Run the real thing',
    text: 'Every build starts the real containers with a real database and uses them like a visitor would. This finds problems that small tests miss.',
  },
  {
    title: 'Ask how it could be attacked',
    text: 'I have the assistant look for ways in and try them on a local copy, never on the live site. It is good at finding holes in its own work when asked directly.',
  },
  {
    title: 'I decide when it ships',
    text: 'The assistant doesn’t merge anything on its own. A change goes live when I say so, and the pipeline then checks the live site.',
  },
];

type Finding = {
  id: string;
  title: string;
  wrong: string;
  found: string;
  fixed: string;
  links: Link[];
};

export const findings: Finding[] = [
  {
    id: 'slow-uploads',
    title: 'A safety limit that could block all my email',
    wrong: 'To protect the server’s memory, the assistant let only two emails in at a time. But a place was taken before checking who was asking, so two very slow uploads from a stranger could shut out all real email.',
    found: 'Asking how the code could be attacked, then trying it on a local copy.',
    fixed: 'Uploads wait on disk, and only email with a correct signature gets a turn. One address can hold at most four places.',
    links: [
      { label: 'Test', url: `${repo}/blob/master/server/mail_abuse_test.go` },
      { label: 'Pull request', url: `${repo}/pull/25` },
    ],
  },
  {
    id: 'deploy-key',
    title: 'A locked-down key that wasn’t',
    wrong: 'The deploy key could only run one script, which sounds safe. But the script accepted a new Docker setup file from whoever used the key, so a stolen key could have read the server’s whole disk.',
    found: 'Reading the script and asking what a thief could do with the key, not what it was meant for.',
    fixed: 'The script now refuses a setup file that differs from the server’s. A test sends it a hostile one on every build.',
    links: [
      { label: 'Script', url: `${repo}/blob/master/deploy/deploy.sh` },
      { label: 'Test', url: `${repo}/blob/master/deploy/deploy-test.sh` },
    ],
  },
  {
    id: 'untrue-claim',
    title: 'A promise the code didn’t keep',
    wrong: 'The sign-in page said there was no log of your profile. The server was writing each visitor’s GitHub username to its log.',
    found: 'Checking each security claim on this site against the code.',
    fixed: 'The log now only says that someone signed in. Two other claims were reworded to say exactly what is true.',
    links: [{ label: 'Code', url: `${repo}/blob/master/server/auth.go` }],
  },
  {
    id: 'certificates',
    title: 'Passing tests, broken in the real container',
    wrong: 'The website checker called every site’s HTTPS certificate invalid. The server’s image is nearly empty, and the list of trusted certificate issuers was missing from it.',
    found: 'Running the finished Docker image instead of trusting the tests on a laptop.',
    fixed: 'The list is now in the image, and every build checks that it’s there.',
    links: [{ label: 'Dockerfile', url: `${repo}/blob/master/Dockerfile` }],
  },
  {
    id: 'bearer',
    title: 'A login check that was too relaxed',
    wrong: 'The server accepted a session token sent without the word “Bearer” in front, which the standard requires. The token still had to be genuine, but loose rules around sign-in tend to become holes later.',
    found: 'Sending the server badly formed requests on purpose.',
    fixed: 'Anything but the standard form is refused, and a test covers it.',
    links: [{ label: 'Test', url: `${repo}/blob/master/server/auth_test.go` }],
  },
  {
    id: 'attachments',
    title: 'One bad attachment lost the rest',
    wrong: 'If one attachment in an email couldn’t be read, the good ones weren’t saved either.',
    found: 'Review before release, asking what happens when part of the input is broken.',
    fixed: 'A broken attachment is skipped and logged, and the others are saved.',
    links: [
      { label: 'Test', url: `${repo}/blob/master/server/attachments_test.go` },
      { label: 'Pull request', url: `${repo}/pull/15` },
    ],
  },
];
