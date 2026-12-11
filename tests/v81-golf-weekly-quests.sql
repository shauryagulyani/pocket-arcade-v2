begin;
do $$
declare
  a uuid:=gen_random_uuid();
  b uuid:=gen_random_uuid();
  week date:=date_trunc('week',now() at time zone 'UTC')::date;
  state jsonb;
begin
  insert into auth.users(id) values(a),(b);
  insert into public.arcade_profiles(id,username) values(a,'GolfQuestAlpha'),(b,'GolfQuestBravo');
  insert into arcade_private.v81_golf_mastery_days(player,day,xp) values
    (a,week,40),(a,week-7,50),(a,week-6,30),(b,week-8,30);
  insert into arcade_private.v8_turn_results(lobby,game,host,guest,outcome,finished_at) values
    (gen_random_uuid(),'moto',a,b,0,week::timestamp at time zone 'UTC');

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',a::text,true);
  state:=public.arcade_v8_weekly_quests();
  assert state#>>'{quests,0,progress}'='1';
  assert state#>>'{quests,1,progress}'='2';
  assert state#>>'{quests,2,progress}'='1';
  assert state#>>'{quests,3,progress}'='1';
  begin
    perform public.arcade_v8_weekly_quests('claim',quest_id=>'golf-days');
    assert false;
  exception when raise_exception then assert sqlerrm='Finish this quest before claiming it.'; end;
  assert public.arcade_v8_weekly_quests('claim',week-7,'golf-days')->>'claimedNow'='true';
  assert public.arcade_v8_weekly_quests('claim',week-7,'golf-days')->>'claimedNow'='false';
  assert public.arcade_v7_progress()->>'xp'='65';
  assert public.arcade_v8_season()->>'xp'='0';

  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.arcade_v8_weekly_quests(week_start=>week-7)#>>'{quests,3,progress}'='0';
  assert public.arcade_v7_progress()->>'xp'='0';
end;
$$;
rollback;
