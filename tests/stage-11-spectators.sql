begin;
do $$
declare
  a constant uuid := '11400000-0000-4000-8000-000000000001';
  b constant uuid := '11400000-0000-4000-8000-000000000002';
  c constant uuid := '11400000-0000-4000-8000-000000000003';
  d constant uuid := '11400000-0000-4000-8000-000000000004';
  e constant uuid := '11400000-0000-4000-8000-000000000005';
  f constant uuid := '11400000-0000-4000-8000-000000000006';
  g constant uuid := '11400000-0000-4000-8000-000000000007';
  ref uuid;
  extra_ref uuid;
  refs uuid[];
  room_id uuid;
  game_code text;
  board jsonb;
begin
  insert into auth.users(id) values (a),(b),(c),(d),(e),(f),(g);
  insert into public.arcade_profiles(id,username) values
    (a,'SpectatorA'),(b,'SpectatorB'),(c,'SpectatorC'),(d,'SpectatorD'),(e,'SpectatorE'),(f,'SpectatorF'),(g,'SpectatorG');
  insert into arcade_private.friendships(player_a,player_b,requester,accepted) values
    (a,c,a,true),(a,d,a,true),(a,e,a,true),(a,f,a,true),(a,g,g,true);
  select array_agg(reference order by player_b) into refs from arcade_private.friendships where player_a=a and player_b<>g;
  select reference into extra_ref from arcade_private.friendships where player_a=a and player_b=g;
  insert into public.arcade_mp_rooms(game,host_id,guest_id,visibility,started,moves)
    values ('shootout',a,b,'invite',true,'[{"ms":640,"points":3},{"ms":700,"points":2}]')
    returning lobby_id,code into room_id,game_code;
  assert not has_table_privilege('authenticated','arcade_private.v8_spectator_invites','select,insert,update,delete');
  assert not has_function_privilege('anon','public.arcade_v8_spectate(text,uuid,uuid,boolean)','execute');
  execute 'set local role authenticated';

  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.arcade_v8_spectate('allow',room_id,allow_watch=>true)->>'shared'='false';
  begin
    perform public.arcade_v8_spectate('invite',room_id,refs[1]);
    assert false,'Both players must agree';
  exception when raise_exception then
    assert sqlerrm='Both players must allow spectators before the host can send invitations.';
  end;
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.arcade_v8_spectate('allow',room_id,allow_watch=>true)->>'shared'='true';
  perform set_config('request.jwt.claim.sub',a::text,true);
  foreach ref in array refs loop
    perform public.arcade_v8_spectate('invite',room_id,ref);
  end loop;
  begin
    perform public.arcade_v8_spectate('invite',room_id,extra_ref);
    assert false,'Spectator slots are limited';
  exception when raise_exception then assert sqlerrm='All four spectator slots are reserved.';
  end;

  perform set_config('request.jwt.claim.sub',g::text,true);
  assert public.arcade_v8_spectate()='[]'::jsonb;
  begin
    perform public.arcade_v8_spectate('watch',room_id);
    assert false,'An invitation is required';
  exception when raise_exception then assert sqlerrm='Spectator access unavailable.';
  end;
  perform set_config('request.jwt.claim.sub',c::text,true);
  assert public.arcade_v8_spectate()->0->>'id'=room_id::text;
  board := public.arcade_v8_spectate('watch',room_id);
  assert board->'players'->0->>'score'='3' and board->'players'->1->>'score'='2';
  assert not (board ? 'code' or board ? 'moves' or board ? 'seat');
  begin
    perform public.arcade_mp('move',game_code,expected_version=>2,move_data=>'{"ms":720}');
    assert false,'The spectator has no seat';
  exception when raise_exception then assert sqlerrm='Room unavailable';
  end;
  perform public.arcade_v8_spectate('leave',room_id);
  assert public.arcade_v8_spectate()='[]'::jsonb;

  execute 'reset role';
  insert into arcade_private.v7_blocks(blocker,blocked) values (b,d);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',d::text,true);
  assert public.arcade_v8_spectate()='[]'::jsonb;
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.arcade_v8_spectate('allow',room_id,allow_watch=>false)->>'shared'='false';
  perform set_config('request.jwt.claim.sub',e::text,true);
  assert public.arcade_v8_spectate()='[]'::jsonb;
end;
$$;
rollback;
