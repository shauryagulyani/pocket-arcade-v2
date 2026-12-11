begin;
do $$
declare
  a uuid:=gen_random_uuid();
  b uuid:=gen_random_uuid();
  c uuid:=gen_random_uuid();
  room uuid;
  player_profile jsonb;
begin
  insert into auth.users(id) values(a),(b),(c);
  insert into public.arcade_profiles(id,username) values(a,'GolfMasterA'),(b,'GolfMasterB'),(c,'GolfMasterC');
  -- A single winner in the first room, a tied lead in the second, and a classic round without mastery.
  for round in 1..3 loop
    insert into arcade_private.v81_golf_rooms(host,course,holes,phase,verified)
    values(a,0,1,'play',round<3) returning id into room;
    insert into arcade_private.v81_golf_players(room,player,seat,joined) values(room,a,1,true),(room,b,2,true),(room,c,3,true);
    insert into arcade_private.v81_golf_cards(room,player,hole,strokes) values(room,a,0,1),(room,b,0,case when round=1 then 2 else 1 end),(room,c,0,3);
    update arcade_private.v81_golf_rooms set phase='finished' where id=room;
  end loop;
  assert not has_table_privilege('authenticated','arcade_private.v81_golf_mastery_days','select,update');
  assert (select xp from arcade_private.v81_golf_mastery_days where player=b)=30;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',a::text,true);
  select value into player_profile from jsonb_array_elements(public.arcade_v81_mastery()) where value->>'id'='golf';
  assert player_profile='{"id":"golf","xp":50,"played":2,"wins":1,"draws":1}'::jsonb;
  perform set_config('request.jwt.claim.sub',b::text,true);
  select value into player_profile from jsonb_array_elements(public.arcade_v81_mastery()) where value->>'id'='golf';
  assert player_profile='{"id":"golf","xp":30,"played":2,"wins":0,"draws":1}'::jsonb;
  perform set_config('request.jwt.claim.sub',c::text,true);
  select value into player_profile from jsonb_array_elements(public.arcade_v81_mastery()) where value->>'id'='golf';
  assert player_profile='{"id":"golf","xp":30,"played":2,"wins":0,"draws":0}'::jsonb;
end;
$$;
rollback;
