begin;
do $$
declare
  a constant uuid := '13500000-0000-4000-8000-000000000001';
  b constant uuid := '13500000-0000-4000-8000-000000000002';
  state jsonb;
  last_cosmetic text;
begin
  insert into auth.users(id) values (a),(b);
  insert into public.arcade_profiles(id,username) values (a,'OriginsAtlas'),(b,'OriginsBeacon');
  insert into arcade_private.v7_rewards (player,reward,xp,awarded_at)
    select a,'daily:isolated-fixture-'||i,25,clock_timestamp() from generate_series(1,112) i;
  assert not has_table_privilege('authenticated','arcade_private.v8_season_equipped','select,insert,update,delete');
  assert not has_function_privilege('anon','public.arcade_v8_season_style(text,text,text)','execute');
  assert (select sum(coins) from arcade_private.v8_season_rewards where season='origins')=330;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',a::text,true);
  state := public.arcade_v8_season();
  assert jsonb_array_length(state->'rewards')=50;
  assert state->'rewards'->0->>'coins'='25';
  assert state->'rewards'->9->>'item'='champion';
  assert state->'rewards'->10->'appearance'->>'name'='Circuit Frame';
  last_cosmetic := state->'rewards'->49->'appearance'->>'id';
  begin
    perform public.arcade_v8_season_style('equip',last_cosmetic);
    assert false,'The reward must be claimed';
  exception when raise_exception then assert sqlerrm='Claim this cosmetic before equipping it.';
  end;
  perform public.arcade_v8_season('claim',tier=>50);
  perform public.arcade_v8_season('claim',tier=>50);
  assert jsonb_array_length(public.arcade_v8_season_style()->'owned')=1;
  assert public.arcade_v8_season_style('equip',last_cosmetic)->'equipped'->'theme'->>'name'='Origins Deluxe';
  assert public.arcade_v8_season_style('clear',slot=>'theme')->'equipped'='{}'::jsonb;
  perform public.arcade_v8_wallet('open');
  perform public.arcade_v8_season('claim',tier=>49);
  perform public.arcade_v8_season('claim',tier=>49);
  assert public.arcade_v8_wallet()->>'balance'='50';
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.arcade_v8_season_style()->'owned'='[]'::jsonb;
  begin
    perform public.arcade_v8_season('claim',tier=>50);
    assert false,'Season XP belongs to the player';
  exception when raise_exception then assert sqlerrm='This reward is still locked.';
  end;
end;
$$;
rollback;
