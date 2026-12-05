-- Apply Stage 9.2 to an isolated copy of the Stage 8.3 schema first.
begin;

create function pg_temp.reject(statement text, expected text)
returns void language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    if position(expected in sqlerrm)>0 then return; end if;
    raise;
  end;
  raise exception 'Expected rejection containing %', expected;
end;
$$;

do $$
declare
  host constant uuid := '9a000000-0000-4000-8000-000000000001';
  guest constant uuid := '9a000000-0000-4000-8000-000000000002';
  outsider constant uuid := '9a000000-0000-4000-8000-000000000003';
  reference uuid;
  invite uuid;
  lobby uuid;
  room jsonb;
  payload jsonb;
  code text;
  engine text;
  game text;
begin
  insert into auth.users(id) values (host),(guest),(outsider);
  insert into public.arcade_profiles(id,username) values (host,'HostV7'),(guest,'GuestV7'),(outsider,'OutsiderV7');
  assert not has_function_privilege('anon','public.arcade_v7_social(text,text,uuid,boolean,boolean,boolean)','execute');
  assert not has_table_privilege('authenticated','arcade_private.v7_social_settings','select');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',host::text,true);
  perform pg_temp.reject($q$select public.arcade_v7_social('request','HOSTV7')$q$,'cannot add yourself');
  payload := public.arcade_v7_social('request','gUEsTv7');
  reference := (payload->'friends'->0->>'id')::uuid;
  assert payload->'friends'->0->>'state'='sent';
  perform pg_temp.reject($q$select public.arcade_v7_social('request','guestv7')$q$,'already exists');
  perform pg_temp.reject(format('select public.arcade_v7_social(''accept'',reference=>%L)',reference),'unavailable');
  assert jsonb_array_length(public.arcade_v7_social('cancel',reference=>reference)->'friends')=0;
  payload := public.arcade_v7_social('request','guestv7');
  reference := (payload->'friends'->0->>'id')::uuid;

  perform set_config('request.jwt.claim.sub',guest::text,true);
  payload := public.arcade_v7_social('heartbeat');
  assert (payload->>'unread')::int=1;
  assert jsonb_array_length(public.arcade_v7_social('decline',reference=>reference)->'friends')=0;

  perform public.arcade_v7_social('settings',allow_requests=>false,show_status=>true);
  perform set_config('request.jwt.claim.sub',host::text,true);
  perform pg_temp.reject($q$select public.arcade_v7_social('request','guestv7')$q$,'unavailable');
  perform set_config('request.jwt.claim.sub',guest::text,true);
  perform public.arcade_v7_social('request','hostv7');
  perform public.arcade_v7_social('heartbeat',in_game=>true);
  perform set_config('request.jwt.claim.sub',host::text,true);
  reference := (public.arcade_v7_social()->'friends'->0->>'id')::uuid;
  assert public.arcade_v7_social('accept',reference=>reference)->'friends'->0->>'status'='in-game';

  perform set_config('request.jwt.claim.sub',guest::text,true);
  perform public.arcade_v7_social('settings',allow_requests=>true,show_status=>false);
  perform set_config('request.jwt.claim.sub',host::text,true);
  assert public.arcade_v7_social()->'friends'->0->>'status' is null;

  for engine,game in values ('turn','shootout'),('live','pong'),('webgl','buildbattle') loop
    room := public.arcade_v7_create_room(engine,game,'invite');
    lobby := (room->>'id')::uuid;
    code := room->>'code';

    perform set_config('request.jwt.claim.sub',guest::text,true);
    perform pg_temp.reject(format('select public.arcade_lobby(''join'',room_code=>%L)',code),'direct invitation');
    if engine='turn' then
      perform pg_temp.reject(format('select public.arcade_mp(''join'',%L)',code),'direct invitation');
    elsif engine='live' then
      perform pg_temp.reject(format('select public.arcade_live(''join'',%L)',code),'direct invitation');
    else
      perform pg_temp.reject(format('select public.arcade_webgl_room(''join'',%L)',code),'direct invitation');
    end if;

    perform set_config('request.jwt.claim.sub',host::text,true);
    perform public.arcade_v7_game_invite('send',reference,engine,lobby);
    perform pg_temp.reject(format('select public.arcade_v7_game_invite(''send'',%L,%L,%L)',reference,engine,lobby),'already sent');
    perform set_config('request.jwt.claim.sub',guest::text,true);
    payload := public.arcade_v7_social();
    invite := (payload->'invites'->0->>'id')::uuid;
    assert not ((payload->'invites'->0) ? 'code');

    perform set_config('request.jwt.claim.sub',outsider::text,true);
    perform pg_temp.reject(format('select public.arcade_v7_game_invite(''accept'',%L)',invite),'Invitation unavailable');
    perform set_config('request.jwt.claim.sub',guest::text,true);
    if engine='turn' then
      perform public.arcade_v7_game_invite('decline',invite);
      assert jsonb_array_length(public.arcade_v7_social()->'invites')=0;
      perform set_config('request.jwt.claim.sub',host::text,true);
      perform public.arcade_v7_game_invite('send',reference,engine,lobby);
      perform set_config('request.jwt.claim.sub',guest::text,true);
      invite := (public.arcade_v7_social()->'invites'->0->>'id')::uuid;
    end if;
    assert public.arcade_v7_game_invite('accept',invite)->>'seat'='1';
    assert jsonb_array_length(public.arcade_v7_social()->'invites')=0;
    perform public.arcade_lobby('ready',engine,lobby_id=>lobby,ready=>true);
    perform set_config('request.jwt.claim.sub',host::text,true);
    perform public.arcade_lobby('ready',engine,lobby_id=>lobby,ready=>true);
    assert public.arcade_lobby('start',engine,lobby_id=>lobby)->>'phase'='playing';
  end loop;

  payload := public.arcade_v7_social('block',reference=>reference);
  assert jsonb_array_length(payload->'friends')=0;
  assert payload->'blocked'->0->>'username'='GuestV7';
  reference := (payload->'blocked'->0->>'id')::uuid;
  perform set_config('request.jwt.claim.sub',guest::text,true);
  perform pg_temp.reject($q$select public.arcade_v7_social('request','hostv7')$q$,'unavailable');
  perform public.arcade_v7_social('unblock',reference=>reference);
  perform pg_temp.reject($q$select public.arcade_v7_social('request','hostv7')$q$,'unavailable');
  perform set_config('request.jwt.claim.sub',host::text,true);
  perform public.arcade_v7_social('unblock',reference=>reference);
  perform public.arcade_v7_social('request','guestv7');
  perform public.arcade_v7_social('request','outsiderv7');
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  reference := (public.arcade_v7_social()->'friends'->0->>'id')::uuid;
  perform public.arcade_v7_social('decline',reference=>reference);
  perform set_config('request.jwt.claim.sub',host::text,true);
  perform pg_temp.reject($q$select public.arcade_v7_social('request','outsiderv7')$q$,'Too many requests');
end;
$$;

rollback;
