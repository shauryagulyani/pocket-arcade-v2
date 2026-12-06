begin;
do $$
declare
  a constant uuid := '13600000-0000-4000-8000-000000000001';
  b constant uuid := '13600000-0000-4000-8000-000000000002';
  c constant uuid := '13600000-0000-4000-8000-000000000003';
  week date := date_trunc('week',now() at time zone 'UTC')::date;
  state jsonb;
begin
  insert into auth.users(id) values (a),(b),(c);
  insert into public.arcade_profiles(id,username) values (a,'QuestAtlas'),(b,'QuestBeacon'),(c,'QuestComet');
  insert into arcade_private.v8_turn_results(lobby,game,host,guest,outcome,finished_at) values
    ('13700000-0000-4000-8000-000000000001','shootout',a,b,0,week::timestamp at time zone 'UTC'),
    ('13700000-0000-4000-8000-000000000002','shootout',b,a,-1,week::timestamp at time zone 'UTC'),
    ('13700000-0000-4000-8000-000000000003','moto',b,a,1,week::timestamp at time zone 'UTC'),
    ('13700000-0000-4000-8000-000000000004','shootout',a,c,0,(week-7)::timestamp at time zone 'UTC'),
    ('13700000-0000-4000-8000-000000000005','moto',a,c,0,(week-8)::timestamp at time zone 'UTC');
  assert not has_function_privilege('anon','public.arcade_v8_weekly_quests(text,date,text)','execute');
  assert not has_table_privilege('authenticated','arcade_private.v7_rewards','select,insert,update,delete');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',a::text,true);
  state := public.arcade_v8_weekly_quests();
  assert state->'quests'->0->>'progress'='1';
  assert state->'quests'->1->>'progress'='2';
  assert state->'quests'->2->>'progress'='1','Repeat opponents and older games must not count';
  begin
    perform public.arcade_v8_weekly_quests('claim',quest_id=>'two-rivals');
    assert false,'Incomplete quests cannot grant XP';
  exception when raise_exception then assert sqlerrm='Finish this quest before claiming it.';
  end;
  assert public.arcade_v8_weekly_quests('claim',quest_id=>'two-modes')->>'claimedNow'='true';
  assert public.arcade_v8_weekly_quests('claim',quest_id=>'two-modes')->>'claimedNow'='false';
  assert public.arcade_v8_weekly_quests('claim',week-7,'first-match')->>'claimedNow'='true';
  assert public.arcade_v7_progress()->>'xp'='110';
  assert public.arcade_v8_season()->>'xp'='0';
  begin
    perform public.arcade_v8_weekly_quests(week_start=>week-14);
    assert false,'Older quest weeks are closed';
  exception when raise_exception then assert sqlerrm='This quest week is closed.';
  end;
  perform set_config('request.jwt.claim.sub',c::text,true);
  state := public.arcade_v8_weekly_quests();
  assert state->'quests'->0->>'progress'='0';
  assert state->'quests'->1->>'claimed'='false';
  assert public.arcade_v7_progress()->>'xp'='0';
end;
$$;
rollback;
