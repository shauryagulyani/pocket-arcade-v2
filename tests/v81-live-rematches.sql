begin;
do $$
declare
  a constant uuid := '81900000-0000-4000-8000-000000000001';
  b constant uuid := '81900000-0000-4000-8000-000000000002';
  c constant uuid := '81900000-0000-4000-8000-000000000003';
  room_id uuid;
  new_room uuid;
  result jsonb;
begin
  insert into auth.users(id) values(a),(b),(c);
  insert into public.arcade_profiles(id,username) values(a,'LiveReplayHost'),(b,'LiveReplayGuest'),(c,'LiveReplayOther');
  insert into arcade_private.friendships(player_a,player_b,requester,accepted) values(a,b,a,true);
  insert into public.arcade_live_rooms(game,host_id,guest_id,visibility,started,snapshot)
    values('hoops',a,b,'invite',true,'{"done":true,"version":4}') returning lobby_id into room_id;
  assert not has_function_privilege('anon','public.arcade_v81_live_rematch(text,uuid)','execute');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',c::text,true);
  begin
    perform public.arcade_v81_live_rematch('ready',room_id);
    assert false,'A nonparticipant should not vote';
  exception when raise_exception then assert sqlerrm='Rematch unavailable.'; end;
  perform set_config('request.jwt.claim.sub',a::text,true);
  result:=public.arcade_v81_live_rematch('ready',room_id);
  assert result='{"you":true,"opponent":false,"created":false}';
  assert public.arcade_v81_live_rematch('cancel',room_id)->>'you'='false';
  perform public.arcade_v81_live_rematch('ready',room_id);
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.arcade_v81_live_rematch('ready',room_id)->>'created'='true';
  result:=public.arcade_v81_live_rematch('open',room_id)->'room';
  new_room:=(result->>'id')::uuid;
  assert new_room<>room_id and result->>'game'='hoops' and result->>'visibility'='invite' and result->>'phase'='lobby';
  assert result->'players'->0->>'ready'='false' and result->'players'->1->>'ready'='false';
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.arcade_v81_live_rematch('open',room_id)->'room'->>'id'=new_room::text;
  assert public.arcade_live('get',room_code=>(public.arcade_lobby('get','live',lobby_id=>room_id)->>'code'))->'snapshot'->>'done'='true';
  assert public.arcade_v81_live_rematch('ready',room_id)->>'created'='true';
  begin
    perform public.arcade_v81_live_rematch('ready',new_room);
    assert false,'Playing again requires a completed result';
  exception when raise_exception then assert sqlerrm='Finish the match first.'; end;
end;
$$;
rollback;
