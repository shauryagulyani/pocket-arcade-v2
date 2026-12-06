-- Test party invitations, roles, match handoff and block isolation on an isolated database.
begin;
do $$
declare
  a constant uuid := '11000000-0000-4000-8000-000000000001';
  b constant uuid := '11000000-0000-4000-8000-000000000002';
  c constant uuid := '11000000-0000-4000-8000-000000000003';
  d constant uuid := '11000000-0000-4000-8000-000000000004';
  e constant uuid := '11000000-0000-4000-8000-000000000005';
  ab uuid;
  ac uuid;
  ad uuid;
  ae uuid;
  first_invite uuid;
  room_id uuid;
  invitation uuid;
  state jsonb;
begin
  insert into auth.users(id) values (a),(b),(c),(d),(e);
  insert into public.arcade_profiles(id,username) values
    (a,'PartyA'),(b,'PartyB'),(c,'PartyC'),(d,'PartyD'),(e,'PartyE');
  insert into arcade_private.friendships(player_a,player_b,requester,accepted) values
    (a,b,a,true),(a,c,a,true),(a,d,a,true),(a,e,a,true);
  select reference into ab from arcade_private.friendships where player_a=a and player_b=b;
  select reference into ac from arcade_private.friendships where player_a=a and player_b=c;
  select reference into ad from arcade_private.friendships where player_a=a and player_b=d;
  select reference into ae from arcade_private.friendships where player_a=a and player_b=e;

  assert not has_table_privilege('authenticated','arcade_private.v8_party_members','select,update,insert,delete');
  assert not has_function_privilege('anon','public.arcade_v8_party(text,uuid,boolean,text)','execute');
  execute 'set local role authenticated';

  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.arcade_v8_party('create')->>'leader'='true';
  perform public.arcade_v8_party('invite',ab);
  perform public.arcade_v8_party('invite',ac);
  perform public.arcade_v8_party('invite',ad);
  perform public.arcade_v8_party('invite',ae);

  perform set_config('request.jwt.claim.sub',b::text,true);
  first_invite := (public.arcade_v8_party()->'invites'->0->>'id')::uuid;
  perform set_config('request.jwt.claim.sub',c::text,true);
  begin
    perform public.arcade_v8_party('accept',first_invite);
    assert false, 'Only the recipient can accept';
  exception when raise_exception then assert sqlerrm='Party invitation unavailable.';
  end;
  perform public.arcade_v8_party('accept',(public.arcade_v8_party()->'invites'->0->>'id')::uuid);
  perform set_config('request.jwt.claim.sub',d::text,true);
  perform public.arcade_v8_party('accept',(public.arcade_v8_party()->'invites'->0->>'id')::uuid);
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform public.arcade_v8_party('accept',first_invite);

  perform set_config('request.jwt.claim.sub',e::text,true);
  begin
    perform public.arcade_v8_party('accept',(public.arcade_v8_party()->'invites'->0->>'id')::uuid);
    assert false, 'Party capacity exceeded';
  exception when raise_exception then assert sqlerrm='This party already has four players.';
  end;
  assert jsonb_array_length(public.arcade_v8_party()->'members')=0;

  perform set_config('request.jwt.claim.sub',a::text,true);
  begin
    perform public.arcade_v8_party('launch',game_id=>'turn:shootout');
    assert false, 'A four-player party should not enter a two-seat lobby';
  exception when raise_exception then assert sqlerrm='This game requires a party of exactly two players.';
  end;
  perform public.arcade_v8_party('remove',d);
  perform public.arcade_v8_party('remove',c);
  perform public.arcade_v8_party('ready',ready=>true);
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform public.arcade_v8_party('ready',ready=>true);
  begin
    perform public.arcade_v8_party('launch',game_id=>'turn:shootout');
    assert false, 'Only the leader can launch';
  exception when raise_exception then assert sqlerrm='Only the party leader can do this.';
  end;

  perform set_config('request.jwt.claim.sub',a::text,true);
  state := public.arcade_v8_party('launch',game_id=>'turn:shootout');
  room_id := (state->'match'->>'id')::uuid;
  assert room_id is not null;
  perform set_config('request.jwt.claim.sub',b::text,true);
  invitation := (public.arcade_v8_party()->'match'->>'invite')::uuid;
  assert public.arcade_v7_game_invite('accept',invitation)->>'seat'='1';
  assert public.arcade_lobby('ready','turn',lobby_id=>room_id,ready=>true)->'players'->1->>'ready'='true';
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform public.arcade_lobby('ready','turn',lobby_id=>room_id,ready=>true);
  assert public.arcade_lobby('start','turn',lobby_id=>room_id)->>'started'='true';
  assert public.arcade_v8_party('transfer',b)->>'leader'='false';

  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.arcade_v8_party()->>'leader'='true';
  perform public.arcade_v7_social('block',reference=>ab);
  assert public.arcade_v8_party()->>'inParty'='false';
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.arcade_v8_party()->>'leader'='true';
  assert jsonb_array_length(public.arcade_v8_party()->'members')=1;
  assert public.arcade_v8_party('leave')->>'inParty'='false';
end;
$$;
rollback;
