import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { LockKeyhole } from 'lucide-react'
import PasswordFields, { newPasswordError } from './PasswordFields'
import { errorMessage, supabase } from './supabase'
import { Notice } from './ui'

export default function ChangePassword() {
  const dialog = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [changed, setChanged] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || busy) return
    const values = new FormData(event.currentTarget)
    const validation = newPasswordError(values)
    setError(validation)
    if (validation) return

    setBusy(true)
    try {
      const { error: failure } = await supabase.auth.updateUser({
        current_password: String(values.get('currentPassword')),
        password: String(values.get('password')),
      })
      if (failure) throw failure
      setChanged(true)
      dialog.current?.close()
    } catch (failure) {
      setError(errorMessage(failure, 'Паролата не можа да се промени. Опитай отново.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="password-action">
      <button type="button" className="button outline" onClick={() => {
        setError('')
        setChanged(false)
        setOpen(true)
        dialog.current?.showModal()
      }}>
        <LockKeyhole size={17} aria-hidden="true" /> Смяна на парола
      </button>
      {changed && <Notice>Паролата е променена.</Notice>}
      <dialog ref={dialog} className="panel password-dialog" aria-labelledby="password-title"
        onCancel={(event) => { if (busy) event.preventDefault() }} onClose={() => setOpen(false)}>
        {open && (
          <form onSubmit={submit} className="form-stack">
            <h2 id="password-title">Смяна на парола</h2>
            <PasswordFields mode="change" busy={busy} />
            {error && <Notice error>{error}</Notice>}
            <div className="password-actions">
              <button type="button" className="button outline" disabled={busy} onClick={() => dialog.current?.close()}>
                Отказ
              </button>
              <button type="submit" className="button primary" disabled={busy}>
                {busy ? 'Запазване…' : 'Запази паролата'}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  )
}
