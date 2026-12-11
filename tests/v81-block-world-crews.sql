begin;
do $$
declare
  crew uuid[] := array[gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid()];
  refs uuid[] := '{}';
  person uuid;
  ref uuid;
  world uuid;
  layout jsonb := '{"format":1,"name":"Workshop","seed":44,"biome":"frost","edits":[[20480,5]]}';
  i integer;
begin
  assert not has_table_privilege('authenticated','arcade_private.v81_block_editors','select,insert,delete');
  for i in 1..5 loop
    person:=crew[i];
    insert into auth.users(id) values(person);
    insert into public.arcade_profiles(id,username) values(person,'CrewPlayer'||i);
  end loop;
  for i in 2..5 loop
    insert into arcade_private.friendships(player_a,player_b,requester,accepted)
      values(least(crew[1],crew[i]),greatest(crew[1],crew[i]),crew[1],true) returning reference into ref;
    refs:=array_append(refs,ref);
  end loop;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',crew[1]::text,true);
  world := (public.arcade_v81_block_world('share',friend_ref=>refs[1],source_id=>gen_random_uuid(),layout=>layout)->>'id')::uuid;
  perform public.arcade_v81_block_world('invite',world_id=>world,friend_ref=>refs[2]);
  perform public.arcade_v81_block_world('invite',world_id=>world,friend_ref=>refs[3]);
  perform public.arcade_v81_block_world('invite',world_id=>world,friend_ref=>refs[3]);
  assert jsonb_array_length(public.arcade_v81_block_world()#>'{worlds,0,editors}')=3;
  begin
    perform public.arcade_v81_block_world('invite',world_id=>world,friend_ref=>refs[4]);
    assert false;
  exception when raise_exception then assert sqlerrm='This world already has three invited editors.'; end;
  for i in 2..4 loop
    perform set_config('request.jwt.claim.sub',crew[i]::text,true);
    assert public.arcade_v81_block_world()#>'{worlds,0,editors}'='[]'::jsonb;
    assert public.arcade_v81_block_world('edit',world_id=>world,expected_revision=>i-1,voxel=>20480+i,block=>i)->>'conflict'='false';
  end loop;
  begin
    perform public.arcade_v81_block_world('unshare',world_id=>world,friend_ref=>refs[1]);
    assert false;
  exception when raise_exception then assert sqlerrm='Only the world owner can revoke access.'; end;
  perform set_config('request.jwt.claim.sub',crew[1]::text,true);
  assert public.arcade_v81_block_world('get',world_id=>world)->>'revision'='4';
  perform public.arcade_v81_block_world('unshare',world_id=>world,friend_ref=>refs[2]);
  perform public.arcade_v81_block_world('invite',world_id=>world,friend_ref=>refs[4]);
  perform set_config('request.jwt.claim.sub',crew[3]::text,true);
  begin
    perform public.arcade_v81_block_world('get',world_id=>world);
    assert false;
  exception when raise_exception then assert sqlerrm='Shared world unavailable.'; end;
  perform set_config('request.jwt.claim.sub',crew[2]::text,true);
  assert public.arcade_v81_block_world('get',world_id=>world)#>'{map,edits}'='[[20480,5],[20482,2],[20483,3],[20484,4]]'::jsonb;
  perform set_config('request.jwt.claim.sub',crew[5]::text,true);
  assert public.arcade_v81_block_world('get',world_id=>world)->>'revision'='4';
  execute 'reset role';
  delete from arcade_private.friendships where reference=refs[4];
  execute 'set local role authenticated';
  begin
    perform public.arcade_v81_block_world('get',world_id=>world);
    assert false;
  exception when raise_exception then assert sqlerrm='Shared world unavailable.'; end;
end;
$$;
rollback;
