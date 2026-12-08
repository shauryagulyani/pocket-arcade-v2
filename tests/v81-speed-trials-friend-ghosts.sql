begin;
do $$
declare
  a constant uuid := '82100000-0000-4000-8000-000000000001';
  b constant uuid := '82100000-0000-4000-8000-000000000002';
  c constant uuid := '82100000-0000-4000-8000-000000000003';
  ref uuid;
  share uuid;
  ghost jsonb;
begin
  insert into auth.users(id) values(a),(b),(c);
  insert into public.arcade_profiles(id,username) values(a,'GhostAtlas'),(b,'GhostBeacon'),(c,'GhostCosmo');
  insert into arcade_private.friendships(player_a,player_b,requester,accepted)
    values(a,b,a,true) returning reference into ref;
  select jsonb_build_object('version',1,'track','harbour','time',12,'splits','[2.4,4.8,7.2,9.6,12]'::jsonb,
    'frames',jsonb_agg(jsonb_build_array(n*.1,390.932*n/120,0) order by n))
    into ghost from generate_series(0,120) n;
  assert not has_function_privilege('anon','public.arcade_v81_speed_ghosts(text,text,uuid,jsonb)','execute');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',a::text,true);
  begin
    perform public.arcade_v81_speed_ghosts('share','harbour',ref,ghost||'{"version":0}');
    assert false,'Version must match';
  exception when raise_exception then assert sqlerrm='This recording uses an unsupported track or format.'; end;
  begin
    perform public.arcade_v81_speed_ghosts('share','harbour',ref,jsonb_set(ghost,'{frames,2,1}',to_jsonb(340)));
    assert false,'Impossible samples must be rejected';
  exception when raise_exception then assert sqlerrm='Invalid ghost trajectory.'; end;
  share:=(public.arcade_v81_speed_ghosts('share','harbour',ref,ghost)->>'id')::uuid;
  assert (public.arcade_v81_speed_ghosts('share','harbour',ref,ghost)->>'id')::uuid=share;
  perform set_config('request.jwt.claim.sub',c::text,true);
  assert public.arcade_v81_speed_ghosts('list','harbour')->'shares'='[]';
  begin
    perform public.arcade_v81_speed_ghosts('load','harbour',share);
    assert false,'Outsider must not load ghost';
  exception when raise_exception then assert sqlerrm='Ghost unavailable.'; end;
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.arcade_v81_speed_ghosts('load','harbour',share)=ghost;
  assert public.arcade_v81_speed_ghosts('list','night')->'shares'='[]';
  assert public.arcade_v81_speed_ghosts('list','harbour')->'shares'->0->>'username'='GhostAtlas';
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform public.arcade_v81_speed_ghosts('remove','harbour',share);
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.arcade_v81_speed_ghosts('list','harbour')->'shares'='[]';
end;
$$;
rollback;
