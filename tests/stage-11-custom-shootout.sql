begin;
do $$
declare
  a constant uuid := '11300000-0000-4000-8000-000000000001';
  b constant uuid := '11300000-0000-4000-8000-000000000002';
  c constant uuid := '11300000-0000-4000-8000-000000000003';
  game_code text;
  room_id uuid;
  result jsonb;
begin
  insert into auth.users(id) values (a),(b),(c);
  insert into public.arcade_profiles(id,username) values (a,'ShootoutA'),(b,'ShootoutB'),(c,'ShootoutC');
  insert into arcade_private.friendships(player_a,player_b,requester,accepted) values (a,b,a,true);
  assert not has_function_privilege('anon','public.arcade_v8_shootout(text,uuid,text,integer,text)','execute');
  execute 'set local role authenticated';

  perform set_config('request.jwt.claim.sub',a::text,true);
  begin
    perform public.arcade_v8_shootout('create',visibility=>'friends',rounds=>6);
    assert false,'Invalid round count';
  exception when raise_exception then assert sqlerrm='Choose a valid round count and timing window.';
  end;
  result := public.arcade_v8_shootout('create',visibility=>'friends',rounds=>1,timing=>'precision');
  room_id := (result->>'id')::uuid;
  game_code := result->>'code';
  assert public.arcade_v8_shootout('get',room_id)='{"rounds":1,"timing":"precision","green":30}'::jsonb;

  perform set_config('request.jwt.claim.sub',c::text,true);
  begin
    perform public.arcade_v8_shootout('get',room_id);
    assert false,'Private rules are available to room participants';
  exception when raise_exception then assert sqlerrm='Shootout unavailable.';
  end;
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.arcade_lobby('join','turn',lobby_id=>room_id)->>'seat'='1';
  perform public.arcade_lobby('ready','turn',lobby_id=>room_id,ready=>true);

  perform set_config('request.jwt.claim.sub',a::text,true);
  perform public.arcade_lobby('ready','turn',lobby_id=>room_id,ready=>true);
  perform public.arcade_lobby('start','turn',lobby_id=>room_id);
  assert public.arcade_mp('move',game_code,expected_version=>0,move_data=>'{"ms":610}')->'moves'->0->>'points'='2';
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.arcade_mp('move',game_code,expected_version=>1,move_data=>'{"ms":640}')->'moves'->1->>'points'='3';
  assert public.arcade_lobby('get','turn',lobby_id=>room_id)->>'phase'='result';
  perform public.arcade_v8_rematch('ready',room_id);
  perform set_config('request.jwt.claim.sub',a::text,true);
  begin
    perform public.arcade_mp('move',game_code,expected_version=>2,move_data=>'{"ms":650}');
    assert false,'A completed custom match cannot gain another shot';
  exception when raise_exception then assert sqlerrm='Match complete';
  end;
  assert public.arcade_v8_rematch('ready',room_id)->>'created'='true';
  result := public.arcade_v8_rematch('open',room_id);
  assert public.arcade_v8_shootout('get',(result->'room'->>'id')::uuid)='{"rounds":1,"timing":"precision","green":30}'::jsonb;
end;
$$;
rollback;
