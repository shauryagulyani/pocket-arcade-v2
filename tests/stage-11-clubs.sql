begin;
do $$
declare
  a constant uuid := '11600000-0000-4000-8000-000000000001';
  b constant uuid := '11600000-0000-4000-8000-000000000002';
  c constant uuid := '11600000-0000-4000-8000-000000000003';
  d constant uuid := '11600000-0000-4000-8000-000000000004';
  ab uuid;
  bc uuid;
  invite uuid;
  report uuid;
  state jsonb;
begin
  insert into auth.users(id) values (a),(b),(c),(d);
  insert into public.arcade_profiles(id,username,owner,admin) values
    (a,'ClubAlex',true,true),(b,'ClubBlair',false,false),(c,'ClubCasey',false,false),(d,'ClubDana',false,false);
  insert into arcade_private.friendships(player_a,player_b,requester,accepted) values (a,b,a,true),(b,c,b,true);
  select reference into ab from arcade_private.friendships where player_a=a and player_b=b;
  select reference into bc from arcade_private.friendships where player_a=b and player_b=c;
  insert into arcade_private.v7_rewards(player,reward,xp) values (b,'achievement:duo',50);
  assert not has_table_privilege('authenticated','arcade_private.v8_club_members','select,insert,update,delete');
  assert not has_function_privilege('anon','public.arcade_v8_club(text,uuid,jsonb)','execute');

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.arcade_v8_club('create',details=>
    '{"name":"Arcade Crew","tag":"crew","logo":"comet","description":"Invitation-only."}')->'club'->>'tag'='CREW';
  perform public.arcade_v8_club('invite',ab);
  perform set_config('request.jwt.claim.sub',b::text,true);
  invite := (public.arcade_v8_club()->'invites'->0->>'id')::uuid;
  perform set_config('request.jwt.claim.sub',d::text,true);
  assert public.arcade_v8_club()->'club'='null'::jsonb;
  assert public.arcade_v8_club()->'members'='[]'::jsonb;
  begin
    perform public.arcade_v8_club('accept',invite);
    assert false,'Only the recipient may accept';
  exception when raise_exception then assert sqlerrm='Club invitation unavailable.';
  end;

  perform set_config('request.jwt.claim.sub',b::text,true);
  state := public.arcade_v8_club('accept',invite);
  assert state->'club'->>'role'='member' and state->'members'->1->>'xp'='50';
  begin
    perform public.arcade_v8_club('invite',bc);
    assert false,'A member cannot invite';
  exception when raise_exception then assert sqlerrm='Club staff access required.';
  end;
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform public.arcade_v8_club('role',b,'{"role":"moderator"}');
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform public.arcade_v8_club('invite',bc);
  begin
    perform public.arcade_v8_club('remove',a);
    assert false,'An owner remains protected';
  exception when raise_exception then assert sqlerrm='This member is protected.';
  end;

  perform set_config('request.jwt.claim.sub',c::text,true);
  invite := (public.arcade_v8_club()->'invites'->0->>'id')::uuid;
  assert public.arcade_v8_club('accept',invite)->'club'->>'count'='3';
  perform public.arcade_v8_club('report',b,'{"category":"member-behaviour"}');
  begin
    perform public.arcade_v8_club('reports');
    assert false,'Report queue is owner-only';
  exception when raise_exception then assert sqlerrm='Owner access required.';
  end;
  assert public.arcade_v8_club('block',b)->'club'='null'::jsonb;

  perform set_config('request.jwt.claim.sub',a::text,true);
  report := (public.arcade_v8_club('reports')->0->>'id')::uuid;
  assert report is not null and public.arcade_v8_club('review',report)='[]'::jsonb;
  assert public.arcade_v8_club('transfer',b)->'club'->>'role'='member';
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.arcade_v8_club()->'club'->>'role'='owner';
  assert public.arcade_v8_club('delete')->'club'='null'::jsonb;
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.arcade_v8_club()->'club'='null'::jsonb;
end;
$$;
rollback;
