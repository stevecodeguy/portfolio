import { Link } from 'react-router';

type Props = { title: string; text: string; to: string; label: string };

// The band at the bottom of a page: where to go next, or how to get in
// touch. Without it, a visitor who reads to the end has nowhere to go.
export default function NextStep({ title, text, to, label }: Props) {
  return (
    <section className='next-step section--dark' aria-label='Next'>
      <div className='container next-step-inner'>
        <div>
          <span className='label'>next</span>
          <h2>{title}</h2>
          <p className='lead'>{text}</p>
        </div>
        <div className='btn-row'>
          <Link to={to} className='btn btn--solid'>{label}</Link>
          <Link to='/contact' className='btn btn--ghost'>Get in touch</Link>
        </div>
      </div>
    </section>
  );
}
