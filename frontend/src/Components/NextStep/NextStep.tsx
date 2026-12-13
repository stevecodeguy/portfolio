import { Link } from 'react-router';

// "light" is for pages where the band would touch another dark part.
type Props = { title: string; to: string; label: string; light?: boolean };

// The band at the bottom of a page: where to go next, or how to get in
// touch. Without it, a visitor who reads to the end has nowhere to go.
export default function NextStep({ title, to, label, light = false }: Props) {
  return (
    <section className={light ? 'next-step' : 'next-step section--dark'} aria-label='Next'>
      <div className='container next-step-inner'>
        <div>
          <span className='label'>next</span>
          <h2>{title}</h2>
        </div>
        <div className='btn-row'>
          <Link to={to} className='btn btn--solid'>{label}</Link>
          <Link to='/contact' className='btn btn--ghost'>Get in touch</Link>
        </div>
      </div>
    </section>
  );
}
