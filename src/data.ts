import type { Client } from './supabase'
import type { ProfileData } from './ProfileForm'
import type { Connection, Contacts, Profile, Suggestion } from './database'

export type Invitation = Connection & { person: Profile; contacts?: Contacts }

export type CommunityData = {
  suggestions: Suggestion[]
  invitations: Invitation[]
}

export async function fetchProfile(client: Client, id: string, signal?: AbortSignal): Promise<ProfileData> {
  const profileQuery = client.from('profiles').select('*').eq('id', id)
  const contactsQuery = client.from('profile_contacts').select('*').eq('user_id', id)
  const selectionsQuery = client.from('profile_topics').select('*').eq('user_id', id)
  const topicsQuery = client.from('topics').select('*').order('category').order('name')
  if (signal) {
    profileQuery.abortSignal(signal)
    contactsQuery.abortSignal(signal)
    selectionsQuery.abortSignal(signal)
    topicsQuery.abortSignal(signal)
  }
  const [profile, contacts, selections, topics] = await Promise.all([
    profileQuery.maybeSingle(), contactsQuery.maybeSingle(), selectionsQuery, topicsQuery,
  ])
  if (profile.error) throw profile.error
  if (contacts.error) throw contacts.error
  if (selections.error) throw selections.error
  if (topics.error) throw topics.error

  return { profile: profile.data, contacts: contacts.data, selections: selections.data, topics: topics.data }
}

export async function fetchCommunity(client: Client, id: string, signal: AbortSignal): Promise<CommunityData> {
  const [suggestions, connections] = await Promise.all([
    client.rpc('discover_people').abortSignal(signal),
    client.from('connections').select('*').order('created_at', { ascending: false }).abortSignal(signal),
  ])
  if (suggestions.error) throw suggestions.error
  if (connections.error) throw connections.error
  if (!connections.data.length) return { suggestions: suggestions.data, invitations: [] }

  const otherPerson = (row: Connection) => row.sender_id === id ? row.receiver_id : row.sender_id
  const peers = connections.data.map(otherPerson)
  const accepted = connections.data.filter((row) => row.status === 'accepted').map(otherPerson)
  const [profiles, contacts] = await Promise.all([
    client.from('profiles').select('*').in('id', peers).abortSignal(signal),
    accepted.length
      ? client.from('profile_contacts').select('*').in('user_id', accepted).abortSignal(signal)
      : { data: [], error: null },
  ])
  if (profiles.error) throw profiles.error
  if (contacts.error) throw contacts.error

  const profilesById = new Map(profiles.data.map((person) => [person.id, person]))
  const contactsById = new Map(contacts.data.map((contact) => [contact.user_id, contact]))
  const invitations = connections.data.flatMap((row) => {
    const peer = otherPerson(row)
    const person = profilesById.get(peer)
    return person ? [{ ...row, person, contacts: contactsById.get(peer) }] : []
  })
  return { suggestions: suggestions.data, invitations }
}
