create table public.messages (
  id bigint generated always as identity primary key,
  connection_id uuid not null references public.connections (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index messages_connection_idx on public.messages (connection_id, id);

alter table public.messages enable row level security;

revoke all on public.messages from public, anon, authenticated;
grant select, insert on public.messages to authenticated;

create policy "Participants read messages of accepted connections"
  on public.messages for select to authenticated using (
    exists (
      select 1 from public.connections
      where id = connection_id and status = 'accepted'
        and (select auth.uid()) in (sender_id, receiver_id)
    )
  );
create policy "Participants write messages on accepted connections"
  on public.messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and exists (
      select 1 from public.connections
      where id = connection_id and status = 'accepted'
        and (select auth.uid()) in (sender_id, receiver_id)
    )
  );

create function public.latest_messages()
returns table (
  connection_id uuid,
  message_id bigint,
  sender_id uuid,
  body text,
  created_at timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  select distinct on (m.connection_id)
    m.connection_id, m.id, m.sender_id, left(m.body, 80), m.created_at
  from public.messages as m
  join public.connections as c on c.id = m.connection_id
  where c.status = 'accepted' and (select auth.uid()) in (c.sender_id, c.receiver_id)
  order by m.connection_id, m.id desc;
$$;

revoke all on function public.latest_messages() from public, anon, authenticated;
grant execute on function public.latest_messages() to authenticated;
