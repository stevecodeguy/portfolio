// Work experience for the home page, and the "Before AI" list on the AI
// review page. Everything here must match the résumé or the GitHub history.
// Don't name clients.

export const numbers: { value: string; label: string }[] = [
  { value: '588', label: 'merged pull requests' },
  { value: '30+', label: 'contests and coupon promotions launched' },
  { value: '6.5M', label: 'people reached by SMS and push campaigns' },
];

export const jobs: { title: string; company: string; years: string; points: string[] }[] = [
  {
    title: 'Full-Stack Web Developer',
    company: 'Six12 Creative',
    years: '2021 – present',
    points: [
      'Builds and maintains Next.js and PostgreSQL apps for major food and drink brands',
      'Set up company monitoring with OpenTelemetry, Prometheus and Grafana',
      'Moved services to automated tests and works on the CI/CD pipeline',
      'Builds dashboards for business staff and trains them to use them',
    ],
  },
  {
    title: 'Programmer Analyst',
    company: 'Concentrix',
    years: '2002 – 2018',
    points: [
      'Built a reporting system that tracked performance for 700 contact centre agents',
      'Built evaluation forms used at every North American site',
    ],
  },
];

// Work finished before the first commit made with Claude Code at work
// (February 27, 2026). Counted from merged pull requests on GitHub.
export const beforeAi = {
  summary:
    '513 of the 588 merged pull requests came before the first work commit with Claude Code, in February 2026. Some examples:',
  examples: [
    { year: '2021', text: 'Closed a hole that let players send made-up scores to a contest game.' },
    { year: '2022', text: 'Cut a Docker image from about 1.3 GB to 170 MB by changing how Next.js was built.' },
    { year: '2023', text: 'Built phone number sign-in for a coupon app, front end and back end.' },
    { year: '2024', text: 'Added unit tests to a contest app with Vitest.' },
    { year: '2025', text: 'Added monitoring with OpenTelemetry and Grafana, to see how live apps are running.' },
  ],
};
