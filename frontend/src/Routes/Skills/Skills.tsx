import NextStep from '../../Components/NextStep/NextStep';
import PageHeader from '../../Components/PageHeader/PageHeader';
import TagList from '../../Components/TagList/TagList';

// Only list things there is real work to point to.
const groups = [
  {
    title: 'Languages',
    items: ['JavaScript', 'TypeScript', 'Go', 'Dart', 'Odin', 'SQL', 'HTML & CSS', 'PHP'],
  },
  {
    title: 'Front end',
    items: ['React', 'Next.js', 'Flutter', 'HTML Canvas', 'Sass', 'WordPress'],
  },
  {
    title: 'Back end & data',
    items: ['Go standard library', 'Node.js', 'Express', 'Serverpod', 'REST APIs', 'PostgreSQL', 'MySQL', 'MongoDB'],
  },
  {
    title: 'DevOps & hosting',
    items: ['Docker & Docker Compose', 'GitHub Actions (CI/CD)', 'Ubuntu servers (DigitalOcean)', 'CachyOS / Arch desktop', 'Caddy web server', 'SSH & firewall hardening', 'DNS & email setup'],
  },
  {
    title: 'Quality & security',
    items: ['Automated tests (Go, Vitest)', 'Full trial run before every deploy', 'Code review', 'Signed webhooks (HMAC)', 'OAuth 2.0 sign-in with PKCE', 'JWT sessions', 'Secrets kept out of git'],
  },
  {
    title: 'Ways of working',
    items: ['AI coding assistants (Claude Code)', 'Git & GitHub pull requests', 'Plain-language documentation', 'Small, frequent releases'],
  },
];

export default function Skills() {
  return (
    <>
      <PageHeader label='skills' title='Tools I use'>
        The languages, tools and habits behind my projects.
      </PageHeader>

      <section className='section'>
        <div className='container skill-grid'>
          {groups.map((g, i) => (
            <div key={g.title} className='skill-box'>
              <h3>
                <span>{String(i + 1).padStart(2, '0')}</span>
                {g.title}
              </h3>
              <TagList tags={g.items} />
            </div>
          ))}
        </div>
      </section>

      <NextStep
        title='See them in use'
        text='A website checker, a PostgreSQL equipment board, and a GitHub sign-in, all running live.'
        to='/demos'
        label='Try the demos'
      />
    </>
  );
}
