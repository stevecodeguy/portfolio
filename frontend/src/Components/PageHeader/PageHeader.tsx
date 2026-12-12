import { useEffect, type ReactNode } from 'react';

type Props = { label?: string; title: string; children?: ReactNode };

// Dark band at the top of each inner page, with a code-style label above the
// title. Also sets the browser tab's title.
export default function PageHeader({ label, title, children }: Props) {
  useEffect(() => {
    document.title = `${title} | Steve Gilkes`;
  }, [title]);

  return (
    <section className='page-header section--dark'>
      <div className='container fade-up'>
        {label && <span className='label'>{label}</span>}
        <h1>{title}</h1>
        {children && <div className='lead'>{children}</div>}
      </div>
    </section>
  );
}
