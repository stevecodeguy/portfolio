import NextStep from '../../Components/NextStep/NextStep';
import PageHeader from '../../Components/PageHeader/PageHeader';
import TagList from '../../Components/TagList/TagList';

type Group = { title: string; items: string[] };

// These two lists must match the résumé: what's used at work, and what has
// only been used in personal projects or tried out.
const atWork: Group[] = [
  { title: 'Languages', items: ['TypeScript', 'JavaScript', 'SQL', 'PHP', 'HTML & CSS'] },
  { title: 'Frameworks & APIs', items: ['Next.js', 'React', 'Node.js', 'REST APIs', 'Webhooks', 'OpenAPI'] },
  { title: 'Database & reports', items: ['PostgreSQL', 'Metabase'] },
  {
    title: 'DevOps & hosting',
    items: ['Docker & Docker Compose', 'GitHub Actions (CI/CD)', 'Linux servers', 'Bash scripts', 'PowerShell scripts', 'NGINX', 'Cloudflare', 'DigitalOcean'],
  },
  {
    title: 'Testing & monitoring',
    items: ['Vitest', 'Jest', 'Cypress', 'OpenTelemetry', 'Prometheus', 'Grafana', 'Jaeger'],
  },
  {
    title: 'Security',
    items: ['SMS one-time login codes', 'NextAuth', 'API keys', 'Security patching (CVEs)', 'Deploy script audits'],
  },
  {
    title: 'Ways of working',
    items: ['Git & GitHub pull requests', 'Code review', 'AI coding assistants (Claude Code)', 'Training and guides for staff'],
  },
];

const tried: Group[] = [
  {
    title: 'This site',
    items: ['Go', 'Caddy', 'OAuth 2.0 with PKCE', 'JWT sessions', 'Signed webhooks (HMAC)', 'DNS & email setup'],
  },
  { title: 'Games and apps', items: ['Odin', 'Flutter & Dart', 'Serverpod', 'HTML Canvas', 'React Native'] },
  { title: 'Also tried', items: ['Python', 'C / C++', 'MongoDB', 'MySQL', 'Express', 'WordPress'] },
];

function Groups({ groups }: { groups: Group[] }) {
  return (
    <div className='skill-grid'>
      {groups.map((g) => (
        <div key={g.title} className='skill-box'>
          <h3>{g.title}</h3>
          <TagList tags={g.items} />
        </div>
      ))}
    </div>
  );
}

export default function Skills() {
  return (
    <>
      <PageHeader label='tools' title='Skills'>
        Languages, tools and platforms.
      </PageHeader>

      <section className='section'>
        <div className='container'>
          <h2>Used at work</h2>
          <Groups groups={atWork} />
        </div>
      </section>

      <section className='section section--soft'>
        <div className='container'>
          <h2>Personal projects</h2>
          <Groups groups={tried} />
        </div>
      </section>

      <NextStep title='Try the demos' to='/demos' label='Go to demos' />
    </>
  );
}
