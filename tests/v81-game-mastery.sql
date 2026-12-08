begin;
do $$
declare
  a constant uuid := '82000000-0000-4000-8000-000000000001';
  b constant uuid := '82000000-0000-4000-8000-000000000002';
  c constant uuid := '82000000-0000-4000-8000-000000000003';
  d constant uuid := '82000000-0000-4000-8000-000000000004';
  e constant uuid := '82000000-0000-4000-8000-000000000005';
  style jsonb;
begin
  insert into auth.users(id) values(a),(b),(c),(d),(e);
  insert into public.arcade_profiles(id,username) values(a,'MasteryAlpha'),(b,'MasteryBravo'),(c,'MasteryCedar'),(d,'MasteryDune'),(e,'MasteryEcho');
  assert not has_function_privilege('anon','public.arcade_v81_mastery()','execute');
  assert not has_table_privilege('authenticated','arcade_private.v81_mastery_stats','select,insert,update,delete');
  insert into arcade_private.v8_turn_results(lobby,game,host,guest,outcome) values
    (gen_random_uuid(),'shootout',a,b,1),
    (gen_random_uuid(),'shootout',b,a,0),
    (gen_random_uuid(),'shootout',a,c,0),
    (gen_random_uuid(),'shootout',a,d,-1),
    (gen_random_uuid(),'shootout',a,e,1),
    (gen_random_uuid(),'moto',b,a,-1);
  insert into arcade_private.v8_turn_results(lobby,game,host,guest,outcome,finished_at)
    values(gen_random_uuid(),'shootout',a,b,1,now()-interval '1 day');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',a::text,true);
  style:=public.arcade_v81_mastery();
  assert style->1->>'xp'='170' and style->1->>'played'='6' and style->1->>'wins'='3' and style->1->>'draws'='2';
  assert style->0->>'xp'='50' and style->0->>'played'='1';
  assert public.arcade_v7_progress()->>'xp'='0';
  assert public.arcade_v8_season()->>'xp'='0';
  perform set_config('request.jwt.claim.sub',c::text,true);
  style:=public.arcade_v81_mastery();
  assert style->1->>'xp'='40' and style->1->>'draws'='1';
  execute 'reset role';
  delete from arcade_private.v8_turn_results where host=a;
  assert (select xp from arcade_private.v81_mastery_stats where player=a and game='shootout')=170;
end;
$$;
rollback;
