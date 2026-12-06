begin;
do $$
declare
  a constant uuid := '11100000-0000-4000-8000-000000000001';
  b constant uuid := '11100000-0000-4000-8000-000000000002';
  c constant uuid := '11100000-0000-4000-8000-000000000003';
  d constant uuid := '11100000-0000-4000-8000-000000000004';
  room_id uuid;
  game_code text;
  friend_room uuid;
  result jsonb;
begin
  insert into auth.users(id) values (a),(b),(c),(d);
  insert into public.arcade_profiles(id,username) values (a,'QueueAlpha'),(b,'QueueBeta'),(c,'QueueGamma'),(d,'QueueDelta');
  insert into arcade_private.friendships(player_a,player_b,requester,accepted) values (b,d,b,true);
  assert not has_table_privilege('authenticated','arcade_private.v8_quick_play_queue','select,insert,update,delete');
  assert not has_function_privilege('anon','public.arcade_v8_quick_play(text,text,text)','execute');

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.arcade_v8_quick_play('get','shootout','casual')->>'available'='0';
  assert public.arcade_v8_quick_play('queue','shootout','casual')->>'status'='waiting';
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.arcade_v8_quick_play('get','shootout','casual')->>'available'='1';
  assert public.arcade_v8_quick_play('queue','shootout','friends')->>'status'='waiting';
  perform set_config('request.jwt.claim.sub',c::text,true);
  assert public.arcade_v8_quick_play('queue','shootout','casual')->>'status'='matched';
  result := public.arcade_v8_quick_play('open')->'room';
  room_id := (result->>'id')::uuid;
  game_code := result->>'code';
  assert result->>'seat'='0' and result->>'visibility'='invite';

  perform set_config('request.jwt.claim.sub',d::text,true);
  assert public.arcade_v8_quick_play('queue','shootout','friends')->>'status'='matched';
  friend_room := (public.arcade_v8_quick_play('open')->'room'->>'id')::uuid;
  assert friend_room<>room_id;
  begin
    perform public.arcade_lobby('join',room_code=>game_code);
    assert false,'A Quick Play seat belongs to the assigned player';
  exception when raise_exception then assert sqlerrm='Room unavailable';
  end;
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.arcade_v8_quick_play('open')->'room'->>'seat'='1';
  assert public.arcade_v8_quick_play('cancel')->>'status'='idle';
  perform set_config('request.jwt.claim.sub',d::text,true);
  assert public.arcade_v8_quick_play()->>'status'='idle';

  perform set_config('request.jwt.claim.sub',a::text,true);
  result := public.arcade_v8_quick_play('open')->'room';
  assert result->>'seat'='1' and (result->>'id')::uuid=room_id;
  perform public.arcade_lobby('ready','turn',lobby_id=>room_id,ready=>true);
  perform set_config('request.jwt.claim.sub',c::text,true);
  perform public.arcade_lobby('ready','turn',lobby_id=>room_id,ready=>true);
  assert public.arcade_lobby('start','turn',lobby_id=>room_id)->>'started'='true';
  assert public.arcade_v8_quick_play()->>'phase'='playing';
  begin
    perform public.arcade_v8_quick_play('cancel');
    assert false,'A playing match must be left explicitly';
  exception when raise_exception then assert sqlerrm='Leave the current match before entering another queue.';
  end;
  assert public.arcade_v8_quick_play('open')->'room'->>'phase'='playing';

  execute 'reset role';
  insert into arcade_private.v7_blocks(blocker,blocked) values (a,c);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',c::text,true);
  assert public.arcade_v8_quick_play()->>'status'='idle';
  begin
    perform public.arcade_mp('move',game_code,expected_version=>0,move_data=>'{"ms":650}');
    assert false,'A blocked match cannot advance';
  exception when raise_exception then assert sqlerrm='Quick Play room unavailable.';
  end;

  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.arcade_v8_quick_play('queue','moto','casual')->>'status'='waiting';
  execute 'reset role';
  update arcade_private.v8_quick_play_queue set expires_at=now()-interval '1 second' where player=b;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',d::text,true);
  assert public.arcade_v8_quick_play('get','moto','casual')->>'available'='0';
  assert public.arcade_v8_quick_play('queue','moto','casual')->>'status'='waiting';
  assert public.arcade_v8_quick_play('cancel')->>'status'='idle';
end;
$$;
rollback;
