begin;
do $$
declare
  host constant uuid := 'b8300000-0000-4000-8000-000000000001';
  guest constant uuid := 'b8300000-0000-4000-8000-000000000002';
  outsider constant uuid := 'b8300000-0000-4000-8000-000000000003';
  rider uuid;
  race uuid;
  public_race uuid;
  code text;
  friendship uuid;
  party uuid;
  ticket uuid;
  lease uuid;
  state jsonb;
begin
  insert into auth.users(id) values(host),(guest),(outsider);
  insert into public.arcade_profiles(id,username) values(host,'MTBLiveHost'),(guest,'MTBLiveGuest'),(outsider,'MTBLiveOther');
  insert into arcade_private.friendships(player_a,player_b,requester,accepted)
    values(host,guest,host,true) returning reference into friendship;
  insert into arcade_private.v8_parties(leader) values(host) returning id into party;
  insert into arcade_private.v8_party_members(player,party,ready) values(host,party,true),(guest,party,true);

  assert not has_table_privilege('authenticated','arcade_private.v83_mtb_results','select,insert,update,delete');
  assert not has_table_privilege('authenticated','arcade_private.v83_mtb_members','select,insert,update,delete');
  assert not has_function_privilege('anon','public.arcade_v83_mtb_rankings(text,text)','execute');
  assert not has_function_privilege('anon','public.arcade_v83_mtb_progress(text,text)','execute');
  assert not has_function_privilege('anon','public.arcade_v83_mtb_live(text,uuid,text,text,text,smallint[],uuid)','execute');
  assert not has_function_privilege('authenticated','public.arcade_v83_mtb_verify(text,uuid,uuid,uuid,integer,integer)','execute');
  assert has_function_privilege('service_role','public.arcade_v83_mtb_verify(text,uuid,uuid,uuid,integer,integer)','execute');

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',host::text,true);
  state:=public.arcade_v83_mtb_live('create',course=>'pinewood',bike_id=>'hardtail');
  race:=(state->>'id')::uuid;
  code:=state->>'code';
  assert state->>'phase'='lobby' and state->>'host'='true';
  assert public.arcade_v83_mtb_live('resume',bike_id=>'hardtail')->>'id'=race::text;
  perform public.arcade_v83_mtb_live('invite',race,friend_ref=>friendship);
  perform public.arcade_v83_mtb_live('invite-party',race);
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  assert public.arcade_v83_mtb_live('invites')='[]'::jsonb;
  begin
    perform public.arcade_v83_mtb_live('sync',race);
    assert false, 'A private room is visible only to its members';
  exception when raise_exception then assert sqlerrm='Room unavailable.'; end;

  assert public.arcade_v83_mtb_live('join',bike_id=>'trail',room_code=>'000000000000')->>'error'='Room unavailable.';
  perform set_config('request.jwt.claim.sub',guest::text,true);
  assert public.arcade_v83_mtb_live('invites')->0->>'id'=race::text;
  assert public.arcade_v83_mtb_live('accept',race,bike_id=>'enduro')->>'id'=race::text;
  assert public.arcade_v83_mtb_live('invites')='[]'::jsonb;
  perform public.arcade_v83_mtb_live('ready',race,bike_id=>'enduro');
  perform set_config('request.jwt.claim.sub',host::text,true);
  perform public.arcade_v83_mtb_live('ready',race,bike_id=>'hardtail');
  state:=public.arcade_v83_mtb_live('start',race);
  assert state->>'phase'='countdown';
  assert jsonb_array_length(state->'riders')=2;
  ticket:=(state->>'ticket')::uuid;

  execute 'reset role';
  update arcade_private.v83_mtb_rooms set start_at=clock_timestamp()-interval '2 minutes' where id=race;
  update arcade_private.v83_mtb_results set start_at=clock_timestamp()-interval '2 minutes' where room=race;
  execute 'set local role authenticated';
  state:=public.arcade_v83_mtb_live('sync',race,packet=>array[1,2450,10,4,0,0,1]::smallint[]);
  assert state->>'phase'='racing' and state->'riders'->0->'score'='null'::jsonb;
  assert state->'riders'->0->'pose'->>1='2450';

  execute 'set local role service_role';
  lease:=(public.arcade_v83_mtb_verify('claim',host,ticket)->>'lease')::uuid;
  assert public.arcade_v83_mtb_verify('finish',host,ticket,lease,63000,60500)->>'score'='63000';
  assert public.arcade_v83_mtb_verify('claim',host,ticket)->>'score'='63000';
  execute 'set local role authenticated';
  assert public.arcade_v83_mtb_live('sync',race)->'riders'->0->>'score'='63000';
  assert public.arcade_v82_mtb('all','pinewood','hardtail')='[]'::jsonb;
  assert public.arcade_v83_mtb_rankings('pinewood','all')='[]'::jsonb;
  assert public.arcade_v83_mtb_progress()->>'xp'='25';
  assert public.arcade_v83_mtb_progress()->'challenges'->1->>'progress'='1';
  assert public.arcade_v83_mtb_progress('claim','daily')->>'claimedNow'='true';
  assert public.arcade_v83_mtb_progress('claim','daily')->>'claimedNow'='false';
  assert public.arcade_v83_mtb_progress()->'challenges'->0->>'claimed'='true';
  execute 'reset role';
  insert into arcade_private.v83_mtb_results(room,round,player,track,bike,start_at,finished_at,score)
    values(race,9,host,'redstone','hardtail',clock_timestamp(),clock_timestamp(),54000),
      (race,10,host,'adelaide','hardtail',clock_timestamp(),clock_timestamp(),55000);
  execute 'set local role authenticated';
  assert public.arcade_v83_mtb_progress()->>'xp'='25';
  assert public.arcade_v83_mtb_progress()->'challenges'->1->>'progress'='3';
  assert jsonb_array_length(public.arcade_v8_season_style()->'owned')=0;
  assert public.arcade_v83_mtb_progress('claim','weekly')->>'claimedNow'='true';
  assert jsonb_array_length(public.arcade_v8_season_style()->'owned')=3;
  assert public.arcade_v8_season_style('equip','mtb-trail-circuit-badge')->'equipped'->'badge'->>'name'='Trail Circuit';
  assert public.arcade_v83_mtb_progress('claim','weekly')->>'claimedNow'='false';

  perform set_config('request.jwt.claim.sub',guest::text,true);
  assert jsonb_array_length(public.arcade_v8_season_style()->'owned')=0;
  perform public.arcade_v83_mtb_live('leave',race);
  perform set_config('request.jwt.claim.sub',host::text,true);
  assert public.arcade_v83_mtb_live('sync',race)->>'phase'='results';
  state:=public.arcade_v83_mtb_live('rematch',race);
  assert state->>'round'='2' and state->>'phase'='lobby' and state->>'ticket' is null;
  perform set_config('request.jwt.claim.sub',guest::text,true);
  assert public.arcade_v83_mtb_live('join',bike_id=>'enduro',room_code=>code)->>'round'='2';
  perform set_config('request.jwt.claim.sub',host::text,true);
  perform public.arcade_v83_mtb_live('leave',race);
  perform set_config('request.jwt.claim.sub',guest::text,true);
  assert public.arcade_v83_mtb_live('sync',race)->>'host'='true';
  perform public.arcade_v83_mtb_live('leave',race);

  for i in 1..9 loop
    execute 'reset role';
    rider:=gen_random_uuid();
    insert into auth.users(id) values(rider);
    insert into public.arcade_profiles(id,username) values(rider,'MTBQueueTest'||i);
    execute 'set local role authenticated';
    perform set_config('request.jwt.claim.sub',rider::text,true);
    state:=public.arcade_v83_mtb_live('queue',course=>'frozen',bike_id=>'downhill');
    if i=1 then public_race:=(state->>'id')::uuid; end if;
    if i<=8 then
      assert state->>'id'=public_race::text and jsonb_array_length(state->'riders')=i;
    else
      assert state->>'id'<>public_race::text and jsonb_array_length(state->'riders')=1;
    end if;
  end loop;
  execute 'reset role';
  insert into arcade_private.v83_mtb_results(room,round,player,track,bike,start_at,finished_at,score)
    values(public_race,1,host,'frozen','downhill',clock_timestamp(),clock_timestamp(),62000),
      (public_race,2,host,'frozen','enduro',clock_timestamp(),clock_timestamp(),61000),
      (public_race,1,guest,'frozen','trail',clock_timestamp(),clock_timestamp(),60000);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',host::text,true);
  state:=public.arcade_v83_mtb_rankings('frozen','weekly');
  assert jsonb_array_length(state)=2;
  assert state->0->>'rider'='MTBLiveGuest';
  assert (state->1->>'score')::integer=61000 and (state->1->>'mine')::boolean;
  execute 'reset role';
end;
$$;
rollback;
