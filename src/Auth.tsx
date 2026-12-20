import { useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowDownRight, ArrowRight, Eye, EyeOff } from 'lucide-react'
import { supabase, errorMessage } from './supabase'
import { Brand, Notice } from './ui'

export default function Auth() {
  const [signup, setSignup] = useState(true)
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || busy) return
    const values = new FormData(event.currentTarget)
    const email = String(values.get('email')).trim()
    const password = String(values.get('password'))
    setBusy(true)
    setError('')
    setNotice('')

    try {
      if (signup) {
        const { data, error: failure } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: new URL(import.meta.env.BASE_URL, window.location.origin).href },
        })
        if (failure) throw failure
        if (!data.session) {
          setNotice('Изпратихме ти линк за потвърждение. Отвори имейла си, за да завършиш регистрацията.')
        }
      } else {
        const { error: failure } = await supabase.auth.signInWithPassword({ email, password })
        if (failure) throw failure
      }
    } catch (failure) {
      setError(errorMessage(failure, 'Възникна проблем. Опитай отново.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-main">
        <header className="auth-header">
          <Brand />
          <button type="button" className="button outline auth-toggle" disabled={busy} onClick={() => {
            setSignup(!signup)
            setError('')
            setNotice('')
          }}>
            {signup ? 'Вход' : 'Регистрация'} <ArrowRight size={17} aria-hidden="true" />
          </button>
        </header>
        <div className="auth-content">
          <h1>{signup ? 'Намери твоята компания.' : 'Добре дошъл отново.'}</h1>
          <p className="auth-intro">
            {signup ? 'Създай профил и открий хора, с които да споделиш хобитата си или да научиш нещо ново.' : 'Влез в HobbyBud, за да видиш предложенията и поканите си.'}
          </p>
          <form onSubmit={submit} className="form-stack">
            <label>
              Имейл
              <input name="email" type="email" autoComplete="email" placeholder="ime@example.com" required />
            </label>
            <label>
              Парола
              <span className="password-field">
                <input name="password" type={showPassword ? 'text' : 'password'}
                  autoComplete={signup ? 'new-password' : 'current-password'}
                  minLength={signup ? 8 : undefined} required placeholder={signup ? 'Поне 8 символа' : 'Твоята парола'} />
                <button type="button" className="icon-button" aria-label="Покажи паролата"
                  aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)}>
                  {showPassword ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
                </button>
              </span>
            </label>
            {error && <Notice error>{error}</Notice>}
            {notice && <Notice>{notice}</Notice>}
            <button type="submit" className="button primary auth-submit" disabled={busy || !supabase}>
              {busy ? 'Изчакване…' : signup ? 'Създай профил' : 'Влез'} <ArrowRight size={19} aria-hidden="true" />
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
