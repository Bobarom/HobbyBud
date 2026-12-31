insert into auth.users (id) values
  ('00000000-0000-0000-0000-000000000001'),
  ('00000000-0000-0000-0000-000000000002'),
  ('00000000-0000-0000-0000-000000000003'),
  ('00000000-0000-0000-0000-000000000004');

set role anon;
do $$
begin
  perform * from public.profiles;
  raise exception 'Anonymous read was allowed';
exception when insufficient_privilege then null;
end
$$;
reset role;

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
select public.save_profile('Алекс', '', 'alex@example.com', '+359880123456', '@alex', '{}',
  array[(select id from public.topics where name = 'Китара')]);

do $$
begin
  perform public.save_profile('Друго име', '', 'invalid', '', '', '{1}', '{}');
  raise exception 'Invalid contact was saved';
exception when check_violation then
  assert (select display_name from public.profiles where id = auth.uid()) = 'Алекс', 'Profile save was not atomic';
  assert (select instagram from public.profile_contacts where user_id = auth.uid()) = 'alex', 'Instagram normalization failed';
end
$$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
select public.save_profile('Боби', '', 'bob@example.com', '', '',
  array[(select id from public.topics where name = 'Китара')], '{}');

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
select public.save_profile('Крис', '', 'chris@example.com', '', '',
  array[(select id from public.topics where name = 'Пиано')], '{}');

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$
declare
  user2 uuid := '00000000-0000-0000-0000-000000000002';
begin
  assert (select id from public.discover_people() limit 1) = user2,
    'Exact hobby match did not rank first';
  assert exists (
    select 1 from public.discover_people() where display_name = 'Крис'
      and shared_topics = '{}' and related_categories = array['Музика']
  ), 'Suggestion from a related category is missing';

  assert (select count(*) from public.profile_contacts) = 1, 'Unrelated contacts were visible';
  begin
    insert into public.connections (sender_id, receiver_id, status)
    values (auth.uid(), user2, 'accepted');
    raise exception 'Sender created an accepted invitation';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.connections (sender_id, receiver_id)
    values (user2, auth.uid());
    raise exception 'Sender impersonation was allowed';
  exception when insufficient_privilege then null;
  end;
end
$$;

insert into public.connections (sender_id, receiver_id) values
  (auth.uid(), '00000000-0000-0000-0000-000000000002'),
  (auth.uid(), '00000000-0000-0000-0000-000000000003');

do $$
begin
  update public.connections set status = 'accepted' where sender_id = auth.uid();
  assert not found, 'Sender could accept their own request';
  assert (select count(*) from public.profile_contacts) = 1, 'Pending requests exposed contacts';
  assert (select count(*) from public.discover_people()) = 0, 'People with existing invitations were suggested';
end
$$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
do $$
declare
  user1 uuid := '00000000-0000-0000-0000-000000000001';
begin
  assert (select count(*) from public.connections) = 1, 'Nonparticipant can see an invitation';
  assert (select count(*) from public.profile_contacts) = 1, 'Recipient saw pending sender contacts';
  begin
    insert into public.connections (sender_id, receiver_id)
    values (auth.uid(), user1);
    raise exception 'Reverse duplicate was allowed';
  exception when unique_violation then null;
  end;

  update public.connections set status = 'accepted' where receiver_id = auth.uid();
  assert found, 'Recipient could not accept an invitation';
  assert exists (select 1 from public.profile_contacts where email = 'alex@example.com'),
    'Recipient could not see accepted contacts';

  update public.connections set status = 'declined' where receiver_id = auth.uid();
  assert not found, 'Recipient could change an answered invitation';
end
$$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
do $$
begin
  update public.connections set status = 'declined' where receiver_id = auth.uid();
  assert found, 'Recipient could not decline an invitation';
  assert (select count(*) from public.profile_contacts) = 1, 'Declined or third-party contacts were visible';
end
$$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$
begin
  assert exists (select 1 from public.profile_contacts where email = 'bob@example.com'),
    'Sender could not see accepted contacts';
  assert not exists (select 1 from public.profile_contacts where email = 'chris@example.com'),
    'Sender could see declined contacts';

  update public.profile_contacts set phone = '+359880000000' where email = 'bob@example.com';
  assert not found, 'Connected users can change each other’s contacts';
end
$$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000004';
select public.save_profile('Дани', '', '', '', '',
  array[(select id from public.topics where name = 'Китара')], '{}');

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
insert into public.connections (sender_id, receiver_id)
  values (auth.uid(), '00000000-0000-0000-0000-000000000004');

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000004';
do $$
declare
  connection_id uuid;
  user1 uuid := '00000000-0000-0000-0000-000000000001';
begin
  update public.connections set status = 'accepted'
    where receiver_id = auth.uid() and sender_id = user1;
  assert found, 'Recipient could not accept the invitation';
  select id into connection_id from public.connections where receiver_id = auth.uid();

  begin
    insert into public.messages (connection_id, sender_id, body)
      values (connection_id, user1, 'Здравей!');
    raise exception 'Recipient forged the sender of a message';
  exception when insufficient_privilege then null;
  end;
end
$$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$
declare
  connection_id uuid;
  user4 uuid := '00000000-0000-0000-0000-000000000004';
begin
  select id into connection_id
    from public.connections where receiver_id = user4;

  insert into public.messages (connection_id, sender_id, body)
    values (connection_id, auth.uid(), 'Здравей! Как върви китарата?');
  assert found, 'Participant could not send a message';

  begin
    insert into public.messages (connection_id, sender_id, body)
      values (connection_id, auth.uid(), '   ');
    raise exception 'Blank message was stored';
  exception when check_violation then null;
  end;
end
$$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000004';
do $$
declare
  user1 uuid := '00000000-0000-0000-0000-000000000001';
begin
  assert (select count(*) from public.messages) = 1, 'Recipient could not read the message';
  assert exists (
    select 1 from public.latest_messages()
    where sender_id = user1
      and body = 'Здравей! Как върви китарата?'
  ), 'Recipient did not see the latest message';
end
$$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
do $$
declare
  user1 uuid := '00000000-0000-0000-0000-000000000001';
begin
  assert (select count(*) from public.messages) = 0, 'Third party read a private message';
  assert not exists (select 1 from public.latest_messages()),
    'Third party saw chat previews';

  begin
    insert into public.messages (connection_id, sender_id, body)
      select id, auth.uid(), 'Чуей'
      from public.connections
      where sender_id = user1 and status = 'declined';
    raise exception 'Message was stored on a declined connection';
  exception when insufficient_privilege then null;
  end;
end
$$;
