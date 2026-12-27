insert into auth.users (id) values
  ('00000000-0000-0000-0000-000000000001'),
  ('00000000-0000-0000-0000-000000000002'),
  ('00000000-0000-0000-0000-000000000003');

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
begin
  assert (select id from public.discover_people() limit 1) = '00000000-0000-0000-0000-000000000002',
    'Exact hobby match did not rank first';
  assert exists (
    select 1 from public.discover_people() where display_name = 'Крис'
      and shared_topics = '{}' and related_categories = array['Музика']
  ), 'Suggestion from a related category is missing';

  assert (select count(*) from public.profile_contacts) = 1, 'Unrelated contacts were visible';
  begin
    insert into public.connections (sender_id, receiver_id, status)
    values (auth.uid(), '00000000-0000-0000-0000-000000000002', 'accepted');
    raise exception 'Sender created an accepted invitation';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.connections (sender_id, receiver_id)
    values ('00000000-0000-0000-0000-000000000002', auth.uid());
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
begin
  assert (select count(*) from public.connections) = 1, 'Nonparticipant can see an invitation';
  assert (select count(*) from public.profile_contacts) = 1, 'Recipient saw pending sender contacts';
  begin
    insert into public.connections (sender_id, receiver_id)
    values (auth.uid(), '00000000-0000-0000-0000-000000000001');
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
