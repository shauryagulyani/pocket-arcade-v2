begin;
do $$
declare
  a constant uuid := '11200000-0000-4000-8000-000000000001';
  b constant uuid := '11200000-0000-4000-8000-000000000002';
  c constant uuid := '11200000-0000-4000-8000-000000000003';
  original uuid;
  next_lobby uuid;
  original_code text;
  next_code text;
  result jsonb;
begin
  insert into auth.users(id) values (a),(b),(c);
  insert into public.arcade_profiles(id,username) values (a,'RematchA'),(b,'RematchB'),(c,'RematchC');
  insert into public.arcade_mp_rooms(game,host_id,guest_id,visibility,started,moves)
    values ('moto',a,b,'invite',true,'[{"score":20,"points":20},{"score":15,"points":15}]')
    returning lobby_id,code into original,original_code;
  assert not has_table_privilege('authenticated','arcade_private.v8_rematches','select,insert,update,delete');
  assert not has_function_privilege('anon','public.arcade_v8_rematch(text,uuid)','execute');
  execute 'set local role authenticated';

  perform set_config('request.jwt.claim.sub',c::text,true);
  begin
    perform public.arcade_v8_rematch('ready',original);
    assert false,'Only participants can vote';
  exception when raise_exception then assert sqlerrm='Rematch unavailable.';
  end;
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.arcade_v8_rematch('ready',original)->>'created'='false';
  assert public.arcade_v8_rematch('cancel',original)->>'you'='false';
  assert public.arcade_v8_rematch('ready',original)->>'you'='true';
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.arcade_v8_rematch('get',original)->>'opponent'='true';
  assert public.arcade_v8_rematch('ready',original)->>'created'='true';
  result := public.arcade_v8_rematch('open',original)->'room';
  next_lobby := (result->>'id')::uuid;
  next_code := result->>'code';
  assert next_lobby<>original and result->>'game'='moto' and result->>'seat'='1'
    and result->>'started'='false' and result->'players'->1->>'ready'='false';
  assert jsonb_array_length(public.arcade_mp('get',original_code)->'moves')=2;
  assert jsonb_array_length(public.arcade_mp('get',next_code)->'moves')=0;

  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.arcade_v8_rematch('open',original)->'room'->>'id'=next_lobby::text;
  execute 'reset role';
  update arcade_private.v8_quick_play_matches set ready_until=now()-interval '1 second' where lobby=next_lobby;
  execute 'set local role authenticated';

  assert public.arcade_v8_rematch('get',original)->>'created'='false';
  assert public.arcade_v8_rematch('ready',original)->>'created'='false';
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.arcade_v8_rematch('ready',original)->>'created'='true';
  assert public.arcade_v8_rematch('open',original)->'room'->>'id'<>next_lobby::text;
end;
$$;
rollback;
