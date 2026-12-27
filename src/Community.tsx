import { AtSign, Check, Compass, Mail, Phone, Send, UserPlus, Users, X } from 'lucide-react'
import type { Contacts, Suggestion } from './database'
import type { Invitation } from './data'
import { Avatar } from './ui'

function ContactLinks({ contacts }: { contacts?: Contacts }) {
  const { email, phone, instagram } = contacts ?? {}
  if (!email && !phone && !instagram) return <p className="muted">Няма добавени контакти.</p>

  return (
    <ul className="contact-links">
      {email && <li><a href={'mailto:' + encodeURIComponent(email).replace('%40', '@')}><Mail size={16} aria-hidden="true" />{email}</a></li>}
      {phone && <li><a href={'tel:' + phone.replace(/[^+0-9]/g, '')}><Phone size={16} aria-hidden="true" />{phone}</a></li>}
      {instagram && <li><a href={'https://www.instagram.com/' + encodeURIComponent(instagram) + '/'} target="_blank" rel="noreferrer">
        <AtSign size={16} aria-hidden="true" />@{instagram}
      </a></li>}
    </ul>
  )
}

export function Discover({ suggestions, busy, onInvite }: {
  suggestions: Suggestion[]
  busy: boolean
  onInvite: (id: string) => void
}) {
  if (!suggestions.length) {
    return (
      <div className="empty panel">
        <span className="empty-icon"><Compass size={25} aria-hidden="true" /></span>
        <h2>Засега няма съвпадения</h2>
        <p>Предложенията ще се появят тук, когато има хора със сходни хобита и интереси.</p>
      </div>
    )
  }

  return (
    <div className="people-grid">
      {suggestions.map((person) => (
        <article className="person-card panel" key={person.id}>
          <div className="person-heading"><Avatar name={person.display_name} /><h2>{person.display_name}</h2></div>
          {person.bio && <p className="person-bio">{person.bio}</p>}
          <div className="tags" aria-label="Общи хобита и интереси">
            {(person.shared_topics.length ? person.shared_topics : person.related_categories)
              .map((name) => <span className="tag" key={name}>{name}</span>)}
          </div>
          <button type="button" className="button outline invite-button" onClick={() => onInvite(person.id)} disabled={busy}>
            <UserPlus size={18} aria-hidden="true" /> Изпрати покана
          </button>
        </article>
      ))}
    </div>
  )
}

export function Invitations({ invitations, userId, busy, onRespond }: {
  invitations: Invitation[]
  userId: string
  busy: boolean
  onRespond: (id: string, status: 'accepted' | 'declined') => void
}) {
  if (!invitations.length) {
    return (
      <div className="empty panel">
        <span className="empty-icon"><Users size={25} aria-hidden="true" /></span>
        <h2>Все още нямаш покани</h2>
        <p>Тук ще виждаш изпратените и получените покани, както и хората, с които си се свързал.</p>
      </div>
    )
  }

  const sections = [
    { title: 'Получени покани', rows: invitations.filter((row) => row.status === 'pending' && row.receiver_id === userId) },
    { title: 'Изпратени покани', rows: invitations.filter((row) => row.status === 'pending' && row.sender_id === userId) },
    { title: 'Свързани хора', rows: invitations.filter((row) => row.status === 'accepted') },
    { title: 'Отказани покани', rows: invitations.filter((row) => row.status === 'declined') },
  ]

  return sections.filter(({ rows }) => rows.length).map(({ title, rows }) => (
    <section key={title} className="invitation-section">
      <h2>{title}</h2>
      <div className="people-grid">
        {rows.map(({ id, person, status, receiver_id, contacts }) => (
          <article className="person-card panel" key={id}>
            <div className="person-heading"><Avatar name={person.display_name} /><h3>{person.display_name}</h3></div>
            {person.bio && <p className="person-bio">{person.bio}</p>}
            {status === 'accepted' && <ContactLinks contacts={contacts} />}
            {status === 'pending' && receiver_id === userId && (
              <div className="invitation-actions">
                <button type="button" className="button primary" disabled={busy} onClick={() => onRespond(id, 'accepted')}>
                  <Check size={18} aria-hidden="true" /> Приеми
                </button>
                <button type="button" className="button outline" disabled={busy} onClick={() => onRespond(id, 'declined')}>
                  <X size={18} aria-hidden="true" /> Откажи
                </button>
              </div>
            )}
            {status === 'pending' && receiver_id !== userId && (
              <p className="pending"><Send size={16} aria-hidden="true" /> Очаква отговор</p>
            )}
          </article>
        ))}
      </div>
    </section>
  ))
}
