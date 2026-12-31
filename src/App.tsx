import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Compass, LogOut, Mail, MessageSquare, UserRound } from 'lucide-react'
import Auth from './Auth'
import Chat from './Chat'
import { Discover, Invitations } from './Community'
import { fetchCommunity, fetchProfile } from './data'
import type { CommunityData } from './data'
import type { ProfileInput } from './database'
import ProfileForm from './ProfileForm'
import type { ProfileData } from './ProfileForm'
import { appUrl, errorMessage, recoveryCallback, recoveryLink, supabase } from './supabase'
import type { Client } from './supabase'
import { Avatar, Brand, Notice } from './ui'

type View = 'discover' | 'invitations' | 'chat' | 'profile'
const navigation = [
  { id: 'discover', label: 'Открий хора', Icon: Compass },
  { id: 'invitations', label: 'Покани', Icon: Mail },
  { id: 'chat', label: 'Чат', Icon: MessageSquare },
  { id: 'profile', label: 'Моят профил', Icon: UserRound },
] as const

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(!supabase)
  const [recovery, setRecovery] = useState<'pending' | 'reset' | 'expired' | null>(recoveryLink && supabase ? 'pending' : null)
  const [passwordChanged, setPasswordChanged] = useState(false)

  useEffect(() => {
    if (!supabase) return
    let active = true
    let awaitingRecovery = recoveryLink
    const { auth } = supabase
    const { data: { subscription } } = auth.onAuthStateChange((event, current) => {
      setSession(current)
      setReady(true)

      if (event === 'PASSWORD_RECOVERY' && current) {
        awaitingRecovery = false
        // Keep the form on reload, bound to the account that opened the recovery link.
        window.history.replaceState({ recoveryUser: current.user.id }, '', appUrl)
        setRecovery('reset')
      } else if (awaitingRecovery) {
        return
      } else if (current && window.history.state?.recoveryUser === current.user.id) {
        setRecovery('reset')
      } else if (event === 'SIGNED_OUT' || event === 'SIGNED_IN') {
        if (window.history.state?.recoveryUser) window.history.replaceState(null, '', appUrl)
        setRecovery(null)
        setPasswordChanged(false)
      }
    })

    // INITIAL_SESSION can arrive before PASSWORD_RECOVERY, or contain an older login
    // when an invalid link fails. Only the recovery event can start a new reset.
    if (recoveryLink) {
      void auth.initialize().then(({ error }) => {
        if (active && (error || !recoveryCallback)) {
          awaitingRecovery = false
          window.history.replaceState(null, '', appUrl)
          setRecovery('expired')
        }
      })
    }

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  if (!ready || recovery === 'pending') return <main className="state-page"><Brand /><Notice>Зареждане…</Notice></main>
  if (recovery === 'expired') return <Auth initialView="forgot" expired onBack={() => setRecovery(null)} />
  if (recovery === 'reset' && session) {
    return <Auth key="reset" initialView="reset" onPasswordChanged={() => {
      window.history.replaceState(null, '', appUrl)
      setRecovery(null)
      setPasswordChanged(true)
    }} />
  }
  if (!session || !supabase) return <Auth />

  return <Workspace client={supabase} key={session.user.id} userId={session.user.id} passwordChanged={passwordChanged} />
}

function Workspace({ client, userId, passwordChanged }: {
  client: Client
  userId: string
  passwordChanged: boolean
}) {
  const [profile, setProfile] = useState<ProfileData | null>(null)
  const [profileError, setProfileError] = useState('')
  const [profileVersion, setProfileVersion] = useState(0)
  const [community, setCommunity] = useState<CommunityData | null>(null)
  const [communityError, setCommunityError] = useState('')
  const [communityVersion, setCommunityVersion] = useState(0)
  const [view, setView] = useState<View>('discover')
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState(passwordChanged ? 'Паролата е променена.' : '')
  const hasProfile = Boolean(profile?.profile)

  useEffect(() => {
    const controller = new AbortController()

    fetchProfile(client, userId, controller.signal).then((data) => {
      if (controller.signal.aborted) return
      setProfile(data)
      setProfileError('')
    }).catch(() => {
      if (!controller.signal.aborted) setProfileError('Профилът не можа да се зареди.')
    })

    return () => controller.abort()
  }, [client, userId, profileVersion])

  useEffect(() => {
    if (!hasProfile) return

    const refresh = () => setCommunityVersion((version) => version + 1)
    const channel = client.channel('invitations:' + userId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'connections', filter: 'sender_id=eq.' + userId }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'connections', filter: 'receiver_id=eq.' + userId }, refresh)
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') refresh()
      })

    window.addEventListener('focus', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      void client.removeChannel(channel)
    }
  }, [client, hasProfile, userId])

  useEffect(() => {
    if (!hasProfile) return

    const controller = new AbortController()
    fetchCommunity(client, userId, controller.signal).then((data) => {
      if (controller.signal.aborted) return
      setCommunity(data)
      setCommunityError('')
    }).catch(() => {
      if (!controller.signal.aborted) setCommunityError('Данните не можаха да се заредят.')
    })

    return () => controller.abort()
  }, [client, userId, hasProfile, communityVersion])

  function navigate(next: View) {
    setView(next)
    setNotice('')
    setActionError('')
    if (next !== 'profile') setCommunityVersion((version) => version + 1)
  }

  async function saveProfile(input: ProfileInput) {
    const { error } = await client.rpc('save_profile', input)
    if (error) throw error

    const { name, about, contact_email, contact_phone, contact_instagram, hobbies, learning } = input
    setProfile((current) => current && ({
      ...current,
      profile: { id: userId, display_name: name, bio: about },
      contacts: {
        user_id: userId,
        email: contact_email || null,
        phone: contact_phone || null,
        instagram: contact_instagram.replace(/^@+/, '') || null,
      },
      selections: [
        ...hobbies.map((topic_id) => ({ user_id: userId, topic_id, kind: 'hobby' as const })),
        ...learning.map((topic_id) => ({ user_id: userId, topic_id, kind: 'learn' as const })),
      ],
    }))
    navigate('discover')
    setNotice('Профилът е запазен.')
  }

  async function handleInvitation(operation: () => Promise<string>) {
    if (busy) return
    setBusy(true)
    setActionError('')
    setNotice('')
    try {
      setNotice(await operation())
    } catch (error) {
      setActionError(errorMessage(error, 'Поканата не можа да се обнови. Опитай отново.'))
    } finally {
      setCommunityVersion((version) => version + 1)
      setBusy(false)
    }
  }

  function sendInvitation(receiverId: string) {
    void handleInvitation(async () => {
      const { error } = await client.from('connections').insert({ sender_id: userId, receiver_id: receiverId })
      if (error) throw error
      setCommunity((current) => current && ({
        ...current,
        suggestions: current.suggestions.filter((person) => person.id !== receiverId),
      }))
      return 'Поканата е изпратена.'
    })
  }

  function respond(id: string, status: 'accepted' | 'declined') {
    void handleInvitation(async () => {
      const { data, error } = await client.from('connections').update({ status })
        .eq('id', id).eq('status', 'pending').select('id').maybeSingle()
      if (error) throw error
      if (!data) return 'На тази покана вече е отговорено.'
      return status === 'accepted' ? 'Поканата е приета.' : 'Поканата е отказана.'
    })
  }

  async function signOut() {
    setActionError('')
    const { error } = await client.auth.signOut({ scope: 'local' })
    if (error) {
      setActionError('Изходът не беше успешен. Опитай отново.')
    }
  }

  const active = hasProfile ? view : 'profile'
  const pending = community?.invitations.filter((row) => row.receiver_id === userId && row.status === 'pending').length ?? 0

  return (
    <div className="workspace">
      <aside className="sidebar">
        <Brand />
        {hasProfile && (
          <nav className="navigation" aria-label="Основна навигация">
            {navigation.map(({ id, label, Icon }) => (
              <button type="button" key={id} onClick={() => navigate(id)} aria-current={active === id ? 'page' : undefined}>
                <Icon size={20} aria-hidden="true" /> <span>{label}</span>
                {id === 'invitations' && pending > 0 && <span className="nav-count">{pending}</span>}
              </button>
            ))}
          </nav>
        )}
        <div className="account">
          {profile?.profile && <div className="account-name"><Avatar name={profile.profile.display_name} /><span>{profile.profile.display_name}</span></div>}
          <button type="button" className="button quiet" onClick={() => void signOut()}><LogOut size={18} aria-hidden="true" /> Изход</button>
        </div>
      </aside>

      <main className="workspace-main">
        {profileError && (
          <div className="form-stack">
            <Notice error>{profileError}</Notice>
            <button type="button" className="button outline" onClick={() => setProfileVersion((version) => version + 1)}>Опитай отново</button>
          </div>
        )}
        {actionError && <Notice error>{actionError}</Notice>}
        {notice && <Notice>{notice}</Notice>}
        {!profile && !profileError && <Notice>Зареждане на профила…</Notice>}
        {profile && active === 'profile' && <ProfileForm data={profile} onSave={saveProfile} />}
        {profile && active === 'chat' && (community
          ? <Chat client={client} userId={userId} conversations={community.invitations.filter((row) => row.status === 'accepted')} />
          : <Notice>Зареждане…</Notice>)}
        {profile && active !== 'profile' && active !== 'chat' && (
          <>
            <header className={active === 'discover' ? 'page-heading discovery-heading' : 'page-heading'}>
              <h1>{active === 'discover' ? 'Открий хора' : 'Покани'}</h1>
              <p>{active === 'discover' ? 'Запознай се с хора, които споделят твоите хобита и интереси.' : 'Виж кой иска да се запознае с теб и управлявай поканите си.'}</p>
            </header>
            {communityError && (
              <div className="form-stack">
                <Notice error>{communityError}</Notice>
                <button type="button" className="button outline" onClick={() => setCommunityVersion((version) => version + 1)}>Опитай отново</button>
              </div>
            )}
            {!community && !communityError && <Notice>Зареждане…</Notice>}
            {community && (active === 'discover'
              ? <Discover suggestions={community.suggestions} busy={busy} onInvite={sendInvitation} />
              : <Invitations invitations={community.invitations} userId={userId} busy={busy} onRespond={respond} />)}
          </>
        )}
      </main>
    </div>
  )
}
