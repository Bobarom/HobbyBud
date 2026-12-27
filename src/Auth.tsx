import { useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowDownRight, ArrowRight, Eye, EyeOff } from 'lucide-react'
import { appUrl, errorMessage, recoveryUrl, supabase } from './supabase'
import { Brand, Notice } from './ui'

const prompts = {
  signup: {
    title: 'Намери твоята компания.',
    intro: 'Създай профил и открий хора, с които да споделиш хобитата си или да научиш нещо ново.',
    submit: 'Създай профил',
  },
  login: {
    title: 'Добре дошъл отново.',
    intro: 'Влез в HobbyBud, за да видиш предложенията и поканите си.',
    submit: 'Влез',
  },
  forgot: {
    title: 'Забравена парола?',
    intro: 'Въведи имейла, с който си се регистрирал, за да получиш линк за нова парола.',
    submit: 'Изпрати линк',
  },
  reset: {
    title: 'Нова парола',
    intro: 'Избери парола с поне 8 символа и я въведи още веднъж.',
    submit: 'Запази паролата',
  },
}

type AuthView = keyof typeof prompts

export default function Auth({ initialView = 'signup', expired, onBack, onPasswordChanged }: {
  initialView?: AuthView
  expired?: boolean
  onBack?: () => void
  onPasswordChanged?: () => void
}) {
  const [view, setView] = useState(initialView)
  const [email, setEmail] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(expired ? 'Линкът е невалиден или е изтекъл. Поискай нов.' : '')
  const [notice, setNotice] = useState('')
  const { title, intro, submit } = prompts[view]

  function navigate(next: AuthView) {
    setView(next)
    setShowPassword(false)
    setError('')
    setNotice('')
    if (next === 'login') onBack?.()
  }

  async function submitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || busy) return
    const values = new FormData(event.currentTarget)
    const password = String(values.get('password') ?? '')
    const address = email.trim()
    setBusy(true)
    setError('')
    setNotice('')

    try {
      if (view === 'forgot') {
        const { error: failure } = await supabase.auth.resetPasswordForEmail(address, { redirectTo: recoveryUrl })
        if (failure) throw failure
        setNotice('Ако има профил с този имейл, ще получиш линк за смяна на паролата.')
      } else if (view === 'reset') {
        if (password !== values.get('repeatPassword')) {
          setError('Паролите не съвпадат.')
          return
        }
        const { error: failure } = await supabase.auth.updateUser({ password })
        if (failure) throw failure
        onPasswordChanged?.()
      } else if (view === 'signup') {
        const { data, error: failure } = await supabase.auth.signUp({
          email: address,
          password,
          options: { emailRedirectTo: appUrl },
        })
        if (failure) throw failure
        if (!data.session) {
          setNotice('Изпратихме ти линк за потвърждение. Отвори имейла си, за да завършиш регистрацията.')
        }
      } else {
        const { error: failure } = await supabase.auth.signInWithPassword({ email: address, password })
        if (failure) throw failure
      }
    } catch (failure) {
      setError(errorMessage(failure, view === 'forgot'
        ? 'Линкът не можа да се изпрати. Опитай отново по-късно.'
        : 'Възникна проблем. Опитай отново.'))
    } finally {
      setBusy(false)
    }
  }

  async function cancelReset() {
    if (!supabase || busy) return
    setBusy(true)
    const { error: failure } = await supabase.auth.signOut({ scope: 'local' })
    if (failure) setError('Изходът не беше успешен. Опитай отново.')
    setBusy(false)
  }

  return (
    <main className="auth-page">
      <section className="auth-main">
        <header className="auth-header">
          <Brand />
          <button type="button" className="button outline auth-toggle" disabled={busy}
            onClick={() => view === 'reset' ? void cancelReset() : navigate(view === 'login' ? 'signup' : 'login')}>
            {view === 'reset' ? 'Отказ' : view === 'login' ? 'Регистрация' : 'Вход'}
            <ArrowRight size={17} aria-hidden="true" />
          </button>
        </header>
        <div className="auth-content">
          <h1>{title}</h1>
          <p className="auth-intro">{intro}</p>
          <form key={view} onSubmit={submitForm} className="form-stack">
            {view !== 'reset' && (
              <label>
                Имейл
                <input name="email" type="email" autoComplete="email" placeholder="ime@example.com"
                  value={email} onChange={(event) => setEmail(event.target.value)} required disabled={busy} />
              </label>
            )}
            {view !== 'forgot' && (
              <label>
                {view === 'reset' ? 'Нова парола' : 'Парола'}
                <span className="password-field">
                  <input name="password" type={showPassword ? 'text' : 'password'}
                    autoComplete={view === 'login' ? 'current-password' : 'new-password'}
                    minLength={view === 'login' ? undefined : 8} required disabled={busy}
                    placeholder={view === 'login' ? 'Твоята парола' : 'Поне 8 символа'} />
                  <button type="button" className="icon-button" aria-label="Покажи паролата"
                    aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)}>
                    {showPassword ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
                  </button>
                </span>
              </label>
            )}
            {view === 'reset' && (
              <label>
                Повтори новата парола
                <input name="repeatPassword" type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password" minLength={8} required disabled={busy} />
              </label>
            )}
            {view === 'login' && (
              <button type="button" className="forgot-link" disabled={busy} onClick={() => navigate('forgot')}>
                Забравена парола?
              </button>
            )}
            {error && <Notice error>{error}</Notice>}
            {notice && <Notice>{notice}</Notice>}
            <button type="submit" className="button primary auth-submit" disabled={busy || !supabase}>
              {busy ? 'Изчакване…' : submit} <ArrowRight size={19} aria-hidden="true" />
            </button>
            {!supabase && <Notice>За да активираш регистрацията, добави настройките на Supabase от README.</Notice>}
          </form>
        </div>
      </section>
      <aside className="auth-visual" aria-label="Хора учат китара заедно">
        <div className="visual-caption">
          <span>Хобитата са по-хубави заедно.</span>
          <ArrowDownRight size={30} aria-hidden="true" />
        </div>
      </aside>
    </main>
  )
}
