export type InterestKind = 'hobby' | 'learn'
export type ConnectionStatus = 'pending' | 'accepted' | 'declined'

export type Profile = {
  id: string
  display_name: string
  bio: string
}

export type Contacts = {
  user_id: string
  email: string | null
  phone: string | null
  instagram: string | null
}

export type Topic = {
  id: number
  name: string
  category: string
}

export type ProfileTopic = {
  user_id: string
  topic_id: number
  kind: InterestKind
}

export type Connection = {
  id: string
  sender_id: string
  receiver_id: string
  status: ConnectionStatus
  created_at: string
}

export type Suggestion = Profile & {
  shared_topics: string[]
  related_categories: string[]
}

export type Message = {
  id: number
  connection_id: string
  sender_id: string
  body: string
  created_at: string
}

export type LatestMessage = {
  connection_id: string
  message_id: number
  sender_id: string
  body: string
  created_at: string
}

export type ProfileInput = {
  name: string
  about: string
  contact_email: string
  contact_phone: string
  contact_instagram: string
  hobbies: number[]
  learning: number[]
}

type Table<Row, Insert = never, Update = never> = {
  Row: Row
  Insert: Insert
  Update: Update
  Relationships: []
}

export type Database = {
  public: {
    Tables: {
      profiles: Table<Profile>
      profile_contacts: Table<Contacts>
      topics: Table<Topic>
      profile_topics: Table<ProfileTopic>
      connections: Table<
        Connection,
        Pick<Connection, 'sender_id' | 'receiver_id'>,
        Pick<Connection, 'status'>
      >
      messages: Table<Message, Pick<Message, 'connection_id' | 'sender_id' | 'body'>>
    }
    Views: Record<string, never>
    Functions: {
      save_profile: { Args: ProfileInput; Returns: undefined }
      discover_people: { Args: never; Returns: Suggestion[] }
      latest_messages: { Args: never; Returns: LatestMessage[] }
    }
    Enums: { interest_kind: InterestKind; connection_status: ConnectionStatus }
    CompositeTypes: Record<string, never>
  }
}
