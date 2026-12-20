import { Sprout } from 'lucide-react'
import type { ReactNode } from 'react'

export function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark"><Sprout size={24} strokeWidth={2.2} aria-hidden="true" /></span>
      <span>Hobby<span>Bud</span></span>
    </div>
  )
}

export function Avatar({ name }: { name: string }) {
  const words = name.trim().split(/\s+/)
  const initials = words.slice(0, 2).map((word) => Array.from(word)[0]).join('').toLocaleUpperCase('bg')
  const color = (name.codePointAt(0) ?? 0) % 4
  return <span className="avatar" data-color={color} aria-hidden="true">{initials}</span>
}

export function Notice({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return <p className={error ? 'notice error' : 'notice'} role={error ? 'alert' : 'status'}>{children}</p>
}
