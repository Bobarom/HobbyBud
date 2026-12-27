import { useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowRight, Check, LockKeyhole } from 'lucide-react'
import ChangePassword from './ChangePassword'
import type { Contacts, Profile, ProfileInput, ProfileTopic, Topic } from './database'
import { errorMessage } from './supabase'
import { Notice } from './ui'

export type ProfileData = {
  profile: Profile | null
  contacts: Contacts | null
  selections: ProfileTopic[]
  topics: Topic[]
}

type Props = {
  data: ProfileData
  onSave: (input: ProfileInput) => Promise<void>
}

function TopicPicker({ title, topics, selected, onChange }: {
  title: string
  topics: Topic[]
  selected: number[]
  onChange: (selection: number[]) => void
}) {
  return (
    <fieldset className="topic-picker">
      <legend>{title}</legend>
      <div className="tags">
        {topics.map(({ id, name }) => (
          <button key={id} type="button" className="topic-button" aria-pressed={selected.includes(id)}
            onClick={() => onChange(selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id])}>
            {selected.includes(id) && <Check size={14} aria-hidden="true" />} {name}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

export default function ProfileForm({ data, onSave }: Props) {
  const { profile, contacts, selections, topics } = data
  const [hobbies, setHobbies] = useState(() => selections.filter(({ kind }) => kind === 'hobby').map(({ topic_id }) => topic_id))
  const [learning, setLearning] = useState(() => selections.filter(({ kind }) => kind === 'learn').map(({ topic_id }) => topic_id))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return

    const form = new FormData(event.currentTarget)
    const value = (key: string) => String(form.get(key) ?? '').trim()

    setError('')
    if (value('name').length < 2) {
      setError('Въведи име с поне два символа.')
      return
    }
    if (hobbies.length + learning.length === 0) {
      setError('Избери поне едно хоби или умение, което искаш да научиш.')
      return
    }

    setBusy(true)
    try {
      await onSave({
        name: value('name'),
        about: value('about'),
        contact_email: value('contact_email'),
        contact_phone: value('contact_phone'),
        contact_instagram: value('contact_instagram'),
        hobbies,
        learning,
      })
    } catch (failure) {
      setError(errorMessage(failure, 'Профилът не можа да се запази. Опитай отново.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <header className="page-heading profile-heading">
        <div>
          <h1>{profile ? 'Моят профил' : 'Да се запознаем.'}</h1>
          <p>Разкажи малко за себе си и избери заниманията, които те вълнуват.</p>
        </div>
        <ChangePassword />
      </header>
      <form className="profile-form" onSubmit={submit}>
        <section className="panel form-stack">
          <h2>За мен</h2>
          <label>
            Име за показване
            <input name="name" autoComplete="nickname" defaultValue={profile?.display_name} minLength={2} maxLength={60}
              required placeholder="Как да се обръщаме към теб?" />
          </label>
          <label>
            Кратко представяне <span className="optional">(по избор)</span>
            <textarea name="about" defaultValue={profile?.bio} maxLength={400} rows={3}
              placeholder="Как обичаш да прекарваш свободното си време?" />
          </label>
        </section>
        <section className="panel form-stack">
          <h2>Хобита и интереси</h2>
          <TopicPicker title="Моите хобита" selected={hobbies} topics={topics} onChange={setHobbies} />
          <TopicPicker title="Искам да науча" selected={learning} topics={topics} onChange={setLearning} />
        </section>
        <section className="panel form-stack">
          <h2>Контакти <span className="optional">(по избор)</span></h2>
          <p className="contact-hint"><LockKeyhole size={16} aria-hidden="true" /> Видими за хората, с които си се свързал.</p>
          <div className="contact-fields">
            <label>
              Имейл за контакт
              <input name="contact_email" type="email" autoComplete="email" defaultValue={contacts?.email ?? ''} maxLength={254} />
            </label>
            <label>
              Телефон
              <input name="contact_phone" type="tel" autoComplete="tel" defaultValue={contacts?.phone ?? ''}
                pattern={String.raw`[+]?[0-9][0-9 .\(\)\-]{5,23}[0-9]`} maxLength={26} />
            </label>
            <label>
              Instagram
              <input name="contact_instagram" defaultValue={contacts?.instagram ?? ''} placeholder="@потребител"
                pattern="@?[a-zA-Z0-9._]{1,30}" maxLength={31} />
            </label>
          </div>
        </section>
        {error && <Notice error>{error}</Notice>}
        <button type="submit" className="button primary profile-submit" disabled={busy}>
          {busy ? 'Запазване…' : profile ? 'Запази промените' : 'Запази и продължи'} <ArrowRight size={18} aria-hidden="true" />
        </button>
      </form>
    </>
  )
}
