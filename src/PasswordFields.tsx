import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'

export function newPasswordError(values: FormData) {
  if (values.get('password') !== values.get('repeatPassword')) return 'Паролите не съвпадат.'
  if (values.get('password') === values.get('currentPassword')) return 'Избери парола, различна от досегашната.'
  return ''
}

export default function PasswordFields({ mode, busy }: {
  mode: 'login' | 'signup' | 'reset' | 'change'
  busy: boolean
}) {
  const [visible, setVisible] = useState(false)
  const type = visible ? 'text' : 'password'
  const repeat = mode === 'reset' || mode === 'change'

  return (
    <>
      {mode === 'change' && (
        <label>
          Текуща парола
          <input name="currentPassword" type={type} autoComplete="current-password" required autoFocus disabled={busy} />
        </label>
      )}
      <label>
        {repeat ? 'Нова парола' : 'Парола'}
        <span className="password-field">
          <input name="password" type={type} autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            minLength={mode === 'login' ? undefined : 8} required disabled={busy}
            placeholder={mode === 'login' ? 'Твоята парола' : 'Поне 8 символа'} />
          <button type="button" className="icon-button" aria-label={repeat ? 'Покажи паролите' : 'Покажи паролата'}
            aria-pressed={visible} disabled={busy} onClick={() => setVisible(!visible)}>
            {visible ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
          </button>
        </span>
      </label>
      {repeat && (
        <label>
          Повтори новата парола
          <input name="repeatPassword" type={type} autoComplete="new-password" minLength={8} required disabled={busy} />
        </label>
      )}
    </>
  )
}
