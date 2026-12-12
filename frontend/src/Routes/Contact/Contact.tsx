import { Link } from 'react-router';

import PageHeader from '../../Components/PageHeader/PageHeader';
import { contact } from '../../data/contact';

export default function Contact() {
  return (
    <>
      <PageHeader label='contact' title='Get in touch'>
        Email is the quickest way to reach me.
      </PageHeader>

      <section className='section'>
        <div className='container contact-grid'>
          <a className='contact-box' href={`mailto:${contact.email}`}>
            <h3>Email</h3>
            <span>{contact.email}</span>
          </a>
          <a className='contact-box' href={contact.github}>
            <h3>GitHub</h3>
            <span>github.com/stevecodeguy</span>
          </a>
          <a className='contact-box' href={contact.linkedin}>
            <h3>LinkedIn</h3>
            <span>Steve Gilkes</span>
          </a>
          <Link className='contact-box' to='/resume'>
            <h3>Résumé</h3>
            <span>View or download</span>
          </Link>
        </div>
      </section>
    </>
  );
}
