import { createClient } from '@supabase/supabase-js'
import type { Database } from './database'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()

export const appUrl = new URL(import.meta.env.BASE_URL, window.location.origin).href
export const recoveryUrl = new URL('?reset-password', appUrl).href

// Supabase consumes the URL fragment during initialization, before React subscribes.
const callback = new URLSearchParams(window.location.hash.slice(1))
const isRecovery = callback.get('type') === 'recovery'
export const recoveryCallback = isRecovery && callback.has('access_token')
export const recoveryLink = isRecovery || new URLSearchParams(window.location.search).has('reset-password')

export const supabase = (() => {
  if (!url || !key) return null
  try {
    return createClient<Database>(url, key)
  } catch {
    return null
  }
})()

export type Client = NonNullable<typeof supabase>

export function errorMessage(error: unknown, fallback: string) {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : null

  switch (code) {
    case 'invalid_credentials': return 'Имейлът или паролата са грешни.'
    case 'email_not_confirmed': return 'Потвърди имейла си, преди да влезеш.'
    case 'weak_password': return 'Избери по-силна парола и опитай отново.'
    case 'same_password': return 'Избери парола, различна от досегашната.'
    case 'current_password_invalid': return 'Текущата парола е грешна.'
    case 'current_password_required': return 'Въведи текущата си парола.'
    case 'user_already_exists': return 'Вече има профил с този имейл.'
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit': return 'Изчакай малко и опитай отново.'
    case '23505': return 'Вече има покана между вас.'
    case '23514': return 'Провери дали данните в профила са в правилния формат.'
    default: return fallback
  }
}
