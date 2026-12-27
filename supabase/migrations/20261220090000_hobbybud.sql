create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 2 and 60),
  bio text not null default '' check (char_length(bio) <= 400)
);

create table public.profile_contacts (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  email text check (char_length(email) <= 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  phone text check (phone ~ '^[+]?[0-9][0-9 .()-]{5,23}[0-9]$'),
  instagram text check (instagram ~ '^[a-zA-Z0-9._]{1,30}$')
);

create table public.topics (
  id smallint generated always as identity primary key,
  name text not null unique,
  category text not null
);

insert into public.topics (name, category) values
  ('Китара', 'Музика'), ('Пиано', 'Музика'), ('Пеене', 'Музика'), ('Музикална продукция', 'Музика'),
  ('Рисуване', 'Изкуство'), ('Фотография', 'Изкуство'), ('Керамика', 'Изкуство'), ('Писане', 'Изкуство'),
  ('Планинарство', 'На открито'), ('Колоездене', 'На открито'), ('Градинарство', 'На открито'),
  ('Бягане', 'Спорт'), ('Йога', 'Спорт'), ('Танци', 'Спорт'), ('Катерене', 'Спорт'),
  ('Програмиране', 'Технологии'), ('Уеб дизайн', 'Технологии'), ('3D моделиране', 'Технологии'),
  ('Готвене', 'Свободно време'), ('Настолни игри', 'Свободно време'), ('Четене', 'Свободно време'),
  ('Английски език', 'Езици'), ('Испански език', 'Езици'), ('Японски език', 'Езици');

create type public.interest_kind as enum ('hobby', 'learn');

create table public.profile_topics (
  user_id uuid not null references public.profiles (id) on delete cascade,
  topic_id smallint not null references public.topics (id),
  kind public.interest_kind not null,
  primary key (user_id, topic_id, kind)
);

create index profile_topics_topic_idx on public.profile_topics (topic_id, user_id);
create index topics_category_idx on public.topics (category);

create type public.connection_status as enum ('pending', 'accepted', 'declined');

create table public.connections (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles (id) on delete cascade,
  receiver_id uuid not null references public.profiles (id) on delete cascade,
  status public.connection_status not null default 'pending',
  created_at timestamptz not null default now(),
  check (sender_id <> receiver_id)
);

create unique index connections_pair_idx on public.connections (
  least(sender_id, receiver_id), greatest(sender_id, receiver_id)
);
create index connections_sender_idx on public.connections (sender_id, status);
create index connections_receiver_idx on public.connections (receiver_id, status);

alter table public.profiles enable row level security;
alter table public.profile_contacts enable row level security;
alter table public.topics enable row level security;
alter table public.profile_topics enable row level security;
alter table public.connections enable row level security;

revoke all on public.profiles, public.profile_contacts, public.topics, public.profile_topics,
  public.connections from public, anon, authenticated;
grant select on public.profiles, public.profile_contacts, public.topics, public.profile_topics,
  public.connections to authenticated;
grant insert (id, display_name, bio), update (display_name, bio) on public.profiles to authenticated;
grant insert (user_id, email, phone, instagram), update (email, phone, instagram)
  on public.profile_contacts to authenticated;
grant insert (user_id, topic_id, kind), delete on public.profile_topics to authenticated;
grant insert (sender_id, receiver_id), update (status) on public.connections to authenticated;

create policy "Profiles are visible to signed-in users"
  on public.profiles for select to authenticated using (true);
create policy "Users create their own profile"
  on public.profiles for insert to authenticated with check (id = (select auth.uid()));
create policy "Users edit their own profile"
  on public.profiles for update to authenticated using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "Participants see their own invitations"
  on public.connections for select to authenticated
  using ((select auth.uid()) in (sender_id, receiver_id));
create policy "Senders create pending invitations"
  on public.connections for insert to authenticated
  with check (sender_id = (select auth.uid()) and status = 'pending');
create policy "Recipients respond to pending invitations"
  on public.connections for update to authenticated
  using (receiver_id = (select auth.uid()) and status = 'pending')
  with check (receiver_id = (select auth.uid()) and status in ('accepted', 'declined'));

create policy "Contacts are visible to owners and accepted connections"
  on public.profile_contacts for select to authenticated using (
    user_id = (select auth.uid()) or exists (
      select 1 from public.connections
      where status = 'accepted' and (
        (sender_id = (select auth.uid()) and receiver_id = user_id)
        or (receiver_id = (select auth.uid()) and sender_id = user_id)
      )
    )
  );
create policy "Users create their own contacts"
  on public.profile_contacts for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Users edit their own contacts"
  on public.profile_contacts for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Topics are visible to signed-in users"
  on public.topics for select to authenticated using (true);
create policy "Profile topics are visible to signed-in users"
  on public.profile_topics for select to authenticated using (true);
create policy "Users add topics to their own profile"
  on public.profile_topics for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Users remove topics from their own profile"
  on public.profile_topics for delete to authenticated using (user_id = (select auth.uid()));

create function public.save_profile(
  name text,
  about text,
  contact_email text,
  contact_phone text,
  contact_instagram text,
  hobbies smallint[],
  learning smallint[]
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if coalesce(cardinality(hobbies), 0) + coalesce(cardinality(learning), 0) = 0 then
    raise exception 'Choose at least one topic' using errcode = '22023';
  end if;

  -- Upserting the profile first serializes simultaneous saves for the same user.
  insert into public.profiles (id, display_name, bio)
  values (current_user_id, btrim(name), btrim(about))
  on conflict (id) do update set display_name = excluded.display_name, bio = excluded.bio;

  insert into public.profile_contacts (user_id, email, phone, instagram)
  values (current_user_id, nullif(btrim(contact_email), ''), nullif(btrim(contact_phone), ''),
    nullif(ltrim(btrim(contact_instagram), '@'), ''))
  on conflict (user_id) do update set email = excluded.email, phone = excluded.phone,
    instagram = excluded.instagram;

  delete from public.profile_topics where user_id = current_user_id;
  insert into public.profile_topics (user_id, topic_id, kind)
  select current_user_id, id, 'hobby'::public.interest_kind from unnest(hobbies) as hobby(id)
  union
  select current_user_id, id, 'learn'::public.interest_kind from unnest(learning) as interest(id);
end;
$$;

create function public.discover_people()
returns table (
  id uuid,
  display_name text,
  bio text,
  shared_topics text[],
  related_categories text[]
)
language sql
stable
security invoker
set search_path = ''
as $$
  with interests as (
    select my.topic_id, my.kind, topic.category
    from public.profile_topics as my
    join public.topics as topic on topic.id = my.topic_id
    where my.user_id = (select auth.uid())
  ),
  candidates as (
    select pt.user_id,
      coalesce(array_agg(distinct t.name order by t.name)
        filter (where i.topic_id = t.id), '{}') as shared_topics,
      array_agg(distinct t.category order by t.category) as categories,
      count(distinct t.id) filter (where i.topic_id = t.id and i.kind <> pt.kind) as learning_matches
    from interests as i
    join public.topics as t on t.category = i.category
    join public.profile_topics as pt on pt.topic_id = t.id
    where pt.user_id <> (select auth.uid()) and not exists (
      select 1 from public.connections as c
      where least(c.sender_id, c.receiver_id) = least((select auth.uid()), pt.user_id)
        and greatest(c.sender_id, c.receiver_id) = greatest((select auth.uid()), pt.user_id)
    )
    group by pt.user_id
  )
  select p.id, p.display_name, p.bio, c.shared_topics, c.categories
  from candidates as c join public.profiles as p on p.id = c.user_id
  order by cardinality(c.shared_topics) desc, c.learning_matches desc, cardinality(c.categories) desc,
    p.display_name, p.id
  limit 30;
$$;

revoke all on function public.save_profile(text, text, text, text, text, smallint[], smallint[]),
  public.discover_people() from public, anon, authenticated;
grant execute on function public.save_profile(text, text, text, text, text, smallint[], smallint[]),
  public.discover_people() to authenticated;

alter publication supabase_realtime add table public.connections;
