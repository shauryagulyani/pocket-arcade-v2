begin;
do $$
declare
  a constant uuid := '81600000-0000-4000-8000-000000000001';
  b constant uuid := '81600000-0000-4000-8000-000000000002';
  c constant uuid := '81600000-0000-4000-8000-000000000003';
  source constant uuid := '81600000-0000-4000-8000-000000000004';
  initial_map constant jsonb := '{"format":1,"name":"Copper House","seed":123,"biome":"mesa","edits":[[20480,6]]}';
  friendship uuid;
  world uuid;
  result jsonb;
begin
  insert into auth.users(id) values(a),(b),(c);
  insert into public.arcade_profiles(id,username) values(a,'VoxelOwner'),(b,'VoxelFriend'),(c,'VoxelOutsider');
  insert into arcade_private.friendships(player_a,player_b,requester,accepted) values(a,b,a,true) returning reference into friendship;
  assert not has_table_privilege('authenticated','arcade_private.v81_block_worlds','select,insert,update,delete');
  assert not has_function_privilege('anon','public.arcade_v81_block_world(text,uuid,uuid,uuid,jsonb,integer,integer,integer)','execute');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',a::text,true);
  begin
    perform public.arcade_v81_block_world('share',friend_ref=>friendship,source_id=>source,layout=>initial_map||'{"edits":[[20480,6],[20480,1]]}');
    assert false,'Duplicate edits rejected';
  exception when raise_exception then assert sqlerrm='Duplicate world edits.'; end;
  result:=public.arcade_v81_block_world('share',friend_ref=>friendship,source_id=>source,layout=>initial_map);
  world:=(result->>'id')::uuid;
  assert result->'map'=initial_map;
  perform set_config('request.jwt.claim.sub',c::text,true);
  assert public.arcade_v81_block_world()->'worlds'='[]';
  begin
    perform public.arcade_v81_block_world('edit',world_id=>world,expected_revision=>1,voxel=>20480,block=>1);
    assert false,'Only participants may edit';
  exception when raise_exception then assert sqlerrm='Shared world unavailable.'; end;
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.arcade_v81_block_world()->'worlds'->0->>'id'=world::text;
  assert public.arcade_v81_block_world('get',world_id=>world,expected_revision=>1)->>'unchanged'='true';
  result:=public.arcade_v81_block_world('edit',world_id=>world,expected_revision=>1,voxel=>20481,block=>8);
  assert result->>'revision'='2' and result->>'conflict'='false';
  perform set_config('request.jwt.claim.sub',a::text,true);
  result:=public.arcade_v81_block_world('edit',world_id=>world,expected_revision=>1,voxel=>20481,block=>7);
  assert result->>'revision'='2' and result->>'conflict'='true';
  assert result->'map'->'edits'='[[20480,6],[20481,8]]';
  result:=public.arcade_v81_block_world('edit',world_id=>world,expected_revision=>2,voxel=>20480,block=>null);
  assert result->'map'->'edits'='[[20481,8]]';
  perform public.arcade_v81_block_world('unshare',world_id=>world);
  perform set_config('request.jwt.claim.sub',b::text,true);
  begin
    perform public.arcade_v81_block_world('get',world_id=>world);
    assert false,'Unsharing must revoke access';
  exception when raise_exception then assert sqlerrm='Shared world unavailable.'; end;
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.arcade_v81_block_world('get',world_id=>world)->'map'->'edits'='[[20481,8]]';
end;
$$;
rollback;
