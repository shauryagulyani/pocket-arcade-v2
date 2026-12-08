begin;
do $$
declare
  a constant uuid := '81000000-0000-4000-8000-000000000001';
  b constant uuid := '81000000-0000-4000-8000-000000000002';
  c constant uuid := '81000000-0000-4000-8000-000000000003';
  friendship uuid;
  invite uuid;
  lobby uuid;
  code text;
  result jsonb;
  input constant jsonb := '{"drive":1,"side":0,"jump_id":"test-1"}';
  snapshot constant jsonb := '{"game":"obstacle-royale","version":1,"state":{"phase":"play"},"done":false}';
begin
  insert into auth.users(id) values(a),(b),(c);
  insert into public.arcade_profiles(id,username) values(a,'ObstacleHost'),(b,'ObstacleGuest'),(c,'ObstacleOther');
  insert into arcade_private.friendships(player_a,player_b,requester,accepted) values(a,b,a,true) returning reference into friendship;
  assert not has_function_privilege('anon','public.arcade_v81_obstacle_room()','execute');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',a::text,true);
  result:=public.arcade_v81_obstacle_room();
  lobby:=(result->>'id')::uuid;
  code:=result->>'code';
  assert result->>'game'='obstacle-royale' and result->>'visibility'='invite';
  perform public.arcade_v7_game_invite('send',friendship,'live',lobby);
  perform set_config('request.jwt.claim.sub',c::text,true);
  begin
    perform public.arcade_lobby('join',room_code=>code);
    assert false,'Knowing a room code cannot replace an invitation';
  exception when raise_exception then assert sqlerrm='A direct invitation is required for this room.'; end;
  perform set_config('request.jwt.claim.sub',b::text,true);
  invite:=(public.arcade_v7_social()->'invites'->0->>'id')::uuid;
  perform public.arcade_v7_game_invite('accept',invite);
  perform public.arcade_lobby('ready','live',lobby_id=>lobby,ready=>true);
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform public.arcade_lobby('ready','live',lobby_id=>lobby,ready=>true);
  perform public.arcade_lobby('start','live',lobby_id=>lobby);
  perform pg_sleep(.19);
  perform public.arcade_live('sync',code,payload=>snapshot);
  perform set_config('request.jwt.claim.sub',b::text,true);
  begin
    perform public.arcade_live('sync',code,payload=>input || '{"drive":7}');
    assert false,'Input outside the supported range must fail';
  exception when raise_exception then assert sqlerrm='Invalid Obstacle Royale controls.'; end;
  result:=public.arcade_live('sync',code,payload=>input);
  assert result->'snapshot'=snapshot;
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.arcade_live('get',code)->'input'=input;
  perform pg_sleep(.19);
  perform public.arcade_live('sync',code,payload=>snapshot || '{"done":true}');
  assert public.arcade_lobby('get','live',lobby_id=>lobby)->>'phase'='result';
end;
$$;
rollback;
