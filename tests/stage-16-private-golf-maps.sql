begin;
do $$
declare
  a constant uuid := '16000000-0000-4000-8000-000000000001';
  b constant uuid := '16000000-0000-4000-8000-000000000002';
  c constant uuid := '16000000-0000-4000-8000-000000000003';
  draft constant uuid := '16000000-0000-4000-8000-000000000004';
  friend_ref uuid;
  share_id uuid;
  valid_map jsonb;
  blocked_map jsonb;
begin
  insert into auth.users(id) values (a),(b),(c);
  insert into public.arcade_profiles(id,username) values (a,'MapAtlas'),(b,'MapBeacon'),(c,'MapComet');
  insert into arcade_private.friendships(player_a,player_b,requester,accepted) values (a,b,a,true) returning reference into friend_ref;
  select jsonb_build_object('format',1,'name','Seaside run','description','A private hole','environment','coast',
    'cells',jsonb_agg(case n when 16 then 'tee' when 17 then 'cup' else 'grass' end order by n)) into valid_map
    from generate_series(1,160) n;
  select valid_map || jsonb_build_object('cells',jsonb_agg(case n when 16 then 'tee' when 17 then 'cup' else 'wall' end order by n))
    into blocked_map from generate_series(1,160) n;
  assert not has_table_privilege('authenticated','arcade_private.v8_shared_golf_maps','select,insert,update,delete');
  assert not has_function_privilege('anon','public.arcade_v8_shared_golf_maps(text,uuid,uuid,jsonb)','execute');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',a::text,true);
  begin
    perform public.arcade_v8_shared_golf_maps('share',friend_ref,draft,blocked_map);
    assert false,'No diagonal or edge wrap between a tee and cup';
  exception when raise_exception then assert sqlerrm='Leave a route between the tee and cup.';
  end;
  begin
    perform public.arcade_v8_shared_golf_maps('share',friend_ref,draft,valid_map || '{"script":"unexpected"}');
    assert false,'Unknown fields must be rejected';
  exception when raise_exception then assert sqlerrm='Choose a valid Pocket Arcade golf map.';
  end;
  share_id := (public.arcade_v8_shared_golf_maps('share',friend_ref,draft,valid_map)->>'id')::uuid;
  assert (public.arcade_v8_shared_golf_maps('share',friend_ref,draft,valid_map)->>'id')::uuid=share_id;
  assert public.arcade_v8_shared_golf_maps()->'maps'->0->>'sent'='true';
  perform set_config('request.jwt.claim.sub',c::text,true);
  assert public.arcade_v8_shared_golf_maps()->'maps'='[]'::jsonb;
  begin
    perform public.arcade_v8_shared_golf_maps('play',share_id);
    assert false,'Someone outside the share cannot load it';
  exception when raise_exception then assert sqlerrm='This map share is unavailable.';
  end;
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.arcade_v8_shared_golf_maps('play',share_id)=valid_map;
  assert public.arcade_v8_shared_golf_maps()->'maps'->0->>'sent'='false';
  assert public.arcade_v8_shared_golf_maps('remove',share_id)->>'removed'='true';
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.arcade_v8_shared_golf_maps()->'maps'='[]'::jsonb;
  share_id := (public.arcade_v8_shared_golf_maps('share',friend_ref,draft,valid_map)->>'id')::uuid;
  execute 'reset role';
  insert into arcade_private.v7_blocks(blocker,blocked) values (b,a);
  execute 'set local role authenticated';
  assert public.arcade_v8_shared_golf_maps()->'maps'='[]'::jsonb;
  begin
    perform public.arcade_v8_shared_golf_maps('play',share_id);
    assert false,'A block must remove play access';
  exception when raise_exception then assert sqlerrm='This map share is unavailable.';
  end;
  execute 'reset role';
  delete from arcade_private.friendships where reference=friend_ref;
  assert not exists (select 1 from arcade_private.v8_shared_golf_maps where id=share_id);
end;
$$;
rollback;
