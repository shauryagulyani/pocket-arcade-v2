-- Run after the migration on an isolated test database. All test rows are rolled back.
begin;

create function pg_temp.must_fail(statement text, expected text)
returns void language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    if position(expected in sqlerrm) > 0 then return; end if;
    raise;
  end;
  raise exception 'Expected rejection containing %', expected;
end;
$$;

do $$
declare
  host_id constant uuid := '6fd22ef0-f484-41a7-8be0-7d0d3be40c60';
  guest_id constant uuid := '6fd22ef0-f484-41a7-8be0-7d0d3be40c61';
  stranger_id constant uuid := '6fd22ef0-f484-41a7-8be0-7d0d3be40c62';
  week date := date_trunc('week',now() at time zone 'UTC')::date;
  host_code uuid;
  invite text;
  friend_id uuid;
  match_id uuid;
  match_code text;
  result jsonb;
  upcoming jsonb;
begin
  insert into auth.users(id) values (host_id),(guest_id),(stranger_id);
  insert into public.arcade_profiles(id,admin,owner,pirate_token) values
    (host_id,true,true,true),(guest_id,false,false,false),(stranger_id,false,false,false);
  insert into public.arcade_gifts(recipient_id,sender_id,kind,item) values(host_id,host_id,'item','champion');
  select p.code into host_code from public.arcade_profiles p where id=host_id;
  insert into public.arcade_ranks(player_id,game,period_start,score) values
    (host_id,'minigolf',week,8),(guest_id,'minigolf',week,7),
    (host_id,'minigolf',date '1970-01-01',8),(guest_id,'minigolf',date '1970-01-01',7),
    (guest_id,'snake',date '1970-01-01',2);
  insert into public.arcade_mp_rooms(game,host_id,guest_id,moves,created_at,expires_at)
    values ('chess',host_id,guest_id,'[{"from":100,"to":68,"promotion":""}]',now()-interval '10 minutes',now()+interval '2 hours')
    returning code into match_code;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',host_id::text,true);
  assert public.arcade_profile()->>'username' is null;
  result := public.arcade_profile_save('Charlie','rocket');
  assert result->>'code'=host_code::text and (result->>'admin')::boolean and (result->>'owner')::boolean;
  assert (result->>'pirate_token')::boolean;
  perform public.arcade_profile_title('champion');
  assert public.arcade_mp('get',match_code)->'moves'->0->>'to'='68';
  perform public.arcade_mp('leave',match_code);
  assert public.arcade_rank_list('minigolf','weekly')->0->>'username'='Unnamed player';
  perform pg_temp.must_fail($q$select public.arcade_profile_save('ab','rocket')$q$, '3–20');
  perform pg_temp.must_fail($q$select public.arcade_profile_save('I have spaces','rocket')$q$, '3–20');
  perform pg_temp.must_fail($q$select public.arcade_profile_save('Charlie','custom image')$q$, 'profile icon');

  perform set_config('request.jwt.claim.sub',guest_id::text,true);
  perform pg_temp.must_fail($q$select public.arcade_profile_save('cHaRLiE','ghost')$q$, 'already taken');
  perform public.arcade_profile_save('Jules','ghost');
  perform pg_temp.must_fail($q$update public.arcade_profiles set admin=true$q$, 'permission denied');
  perform pg_temp.must_fail($q$select public.arcade_admin_by_name('Charlie','inspect')$q$, 'Admin access required');
  perform pg_temp.must_fail($q$select public.arcade_gift_by_name('Charlie','coins',100,null)$q$, 'Admin access required');
  perform pg_temp.must_fail($q$select * from public.arcade_mp_rooms$q$, 'permission denied');
  perform pg_temp.must_fail($q$select * from arcade_private.friend_invites$q$, 'permission denied');

  perform set_config('request.jwt.claim.sub',host_id::text,true);
  perform public.arcade_profile_save('CharlieArcade','rocket');
  perform public.arcade_rank_publish('snake','all',week,9);
  perform public.arcade_rank_publish('parkingmaster','weekly',week,11);
  perform public.arcade_rank_publish('buildbattle','all',week,2);
  perform public.arcade_rank_publish('checkers','all',week,3);
  perform public.arcade_rank_publish('minigolf','weekly',week,9);
  result := public.arcade_rank_list('minigolf','weekly');
  assert result->0->>'username'='Jules' and (result->0->>'rank')::int=1;
  assert result->1->>'username'='CharlieArcade' and (result->1->>'score')::int=8 and (result->1->>'mine')::boolean;
  assert result->1->>'icon'='rocket' and result->1->>'title'='champion';
  assert not (result->1 ?| array['code','player_id','admin']);
  assert public.arcade_rank_list('minigolf','all')->1->>'username'='CharlieArcade';
  assert public.arcade_rank_list('snake','all')->0->>'username'='CharlieArcade';

  perform public.arcade_gift_by_name('jULes','coins',125,null);
  perform public.arcade_gift_by_name('Jules','item',null,'space');
  perform public.arcade_admin_by_name('Jules','blacklist');
  perform set_config('request.jwt.claim.sub',guest_id::text,true);
  result := public.arcade_token_roll();
  assert (result->>'token_blacklisted')::boolean and not (result->>'won')::boolean;
  perform set_config('request.jwt.claim.sub',host_id::text,true);
  result := public.arcade_gift_by_name('Jules','pirate_token',null,null);
  assert (result->>'pirate_token')::boolean and (result->>'token_blacklisted')::boolean;

  invite := public.arcade_friends('invite')->>'code';
  result := public.arcade_lobby('create','turn','shootout','friends');
  match_id := (result->>'id')::uuid;
  match_code := result->>'code';

  perform set_config('request.jwt.claim.sub',guest_id::text,true);
  assert jsonb_array_length(public.arcade_inbox())=2 and (public.arcade_profile()->>'pirate_token')::boolean;
  assert public.arcade_room_list()='[]'::jsonb;
  perform pg_temp.must_fail(format('select public.arcade_lobby(%L,room_code=>%L)','join',match_code), 'unavailable');
  perform pg_temp.must_fail(format('select public.arcade_mp(%L,%L)','join',match_code), 'unavailable');
  result := public.arcade_friends('redeem',invite);
  friend_id := (result->0->>'id')::uuid;
  assert result->0->>'state'='sent';
  assert public.arcade_room_list()='[]'::jsonb;
  perform pg_temp.must_fail(format('select public.arcade_friends(%L,friend_ref=>%L)','accept',friend_id), 'unavailable');
  perform pg_temp.must_fail(format('select public.arcade_friends(%L,%L)','redeem',invite), 'unavailable');

  perform set_config('request.jwt.claim.sub',host_id::text,true);
  result := public.arcade_friends('accept',friend_ref=>friend_id);
  assert result->0->>'state'='accepted';
  perform pg_temp.must_fail(format('select public.arcade_lobby(%L,%L,lobby_id=>%L)','start','turn',match_id), 'ready');
  perform public.arcade_lobby('ready','turn',lobby_id=>match_id,ready=>true);

  perform set_config('request.jwt.claim.sub',guest_id::text,true);
  result := public.arcade_room_list();
  assert result->0->>'username'='CharlieArcade' and not (result->0 ? 'code');
  result := public.arcade_lobby('join','turn',lobby_id=>match_id);
  assert (result->>'seat')::int=1 and result->>'code'=match_code;
  perform pg_temp.must_fail(format('select public.arcade_lobby(%L,%L,lobby_id=>%L)','start','turn',match_id), 'Only the host');
  perform public.arcade_lobby('ready','turn',lobby_id=>match_id,ready=>true);

  perform set_config('request.jwt.claim.sub',stranger_id::text,true);
  perform public.arcade_profile_save('Visitor','star');
  assert public.arcade_room_list()='[]'::jsonb;
  perform pg_temp.must_fail(format('select public.arcade_lobby(%L,%L,lobby_id=>%L)','get','turn',match_id), 'unavailable');
  perform pg_temp.must_fail(format('select public.arcade_lobby(%L,room_code=>%L)','join',match_code), 'unavailable');

  perform set_config('request.jwt.claim.sub',host_id::text,true);
  perform pg_temp.must_fail(format('select public.arcade_mp(%L,%L,expected_version=>0,move_data=>%L)','move',match_code,'{"ms":650}'), 'not active');
  result := public.arcade_lobby('start','turn',lobby_id=>match_id);
  assert result->>'phase'='playing';
  assert public.arcade_mp('move',match_code,expected_version=>0,move_data=>'{"ms":650}')->'moves'->0->>'points'='3';
  perform public.arcade_lobby('leave','turn',lobby_id=>match_id);
  perform pg_temp.must_fail(format('select public.arcade_lobby(%L,room_code=>%L)','join',match_code), 'unavailable');

  result := public.arcade_lobby('create','live','pong','invite');
  match_id := (result->>'id')::uuid;
  match_code := result->>'code';
  perform set_config('request.jwt.claim.sub',guest_id::text,true);
  assert public.arcade_room_list()='[]'::jsonb;
  perform pg_temp.must_fail(format('select public.arcade_lobby(%L,%L,lobby_id=>%L)','join','live',match_id), 'unavailable');
  result := public.arcade_lobby('join',room_code=>match_code);
  assert result->>'engine'='live' and result->>'phase'='lobby';
  perform pg_temp.must_fail(format('select public.arcade_live(%L,%L,payload=>%L)','sync',match_code,'{}'), 'has not started');
  perform public.arcade_lobby('leave','live',lobby_id=>match_id);

  execute 'reset role';
  update public.arcade_live_rooms set expires_at=now()-interval '1 second' where code=match_code;
  execute 'set local role authenticated';
  perform pg_temp.must_fail(format('select public.arcade_lobby(%L,room_code=>%L)','join',match_code), 'expired');

  perform set_config('request.jwt.claim.sub',host_id::text,true);
  upcoming := public.arcade_lobby('create','webgl','buildbattle','friends');
  match_id := (upcoming->>'id')::uuid;
  match_code := upcoming->>'code';
  perform public.arcade_lobby('ready','webgl',lobby_id=>match_id,ready=>true);

  perform set_config('request.jwt.claim.sub',guest_id::text,true);
  perform public.arcade_lobby('join','webgl',lobby_id=>match_id);
  perform public.arcade_lobby('ready','webgl',lobby_id=>match_id,ready=>true);
  assert public.arcade_webgl_room('join',match_code)->>'phase'='lobby';
  perform set_config('request.jwt.claim.sub',host_id::text,true);
  result := public.arcade_lobby('start','webgl',lobby_id=>match_id);
  assert result->>'phase'='playing';
  result := public.arcade_webgl_room('join',match_code);
  assert result->>'round'='1' and result->'players'->1->>'name'='Jules';

  perform public.arcade_admin_by_name('Jules','ban','test suspension',1);
  perform set_config('request.jwt.claim.sub',guest_id::text,true);
  perform pg_temp.must_fail($q$select public.arcade_room_list()$q$, 'banned');
  perform pg_temp.must_fail($q$select public.arcade_profile_save('AnotherName','cat')$q$, 'banned');
  perform pg_temp.must_fail(format('select public.arcade_webgl_room(%L,%L)','sync',match_code), 'banned');
  execute 'reset role';
end;
$$;

rollback;
