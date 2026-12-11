begin;
do $$
declare
  a constant uuid := '13000000-0000-4000-8000-000000000001';
  b constant uuid := '13000000-0000-4000-8000-000000000002';
begin
  insert into auth.users(id) values (a),(b);
  insert into public.arcade_profiles(id,username) values (a,'OriginsA'),(b,'OriginsB');
  insert into arcade_private.v7_rewards (player,reward,xp,awarded_at) values
    (a,'daily:old-fixture',25,(select starts_at-interval '1 day' from arcade_private.v8_seasons where id='origins')),
    (a,'achievement:duo',50,clock_timestamp());
  assert not has_table_privilege('authenticated','arcade_private.v8_season_claims','select,insert,update,delete');
  assert not has_function_privilege('anon','public.arcade_v8_season(text,text,integer)','execute');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.arcade_v8_season()->>'xp'='50';
  assert public.arcade_v8_season()->'rewards'->9->>'tier'='10';
  begin
    perform public.arcade_v8_season('claim',tier=>3);
    assert false,'Unqualified reward';
  exception when raise_exception then assert sqlerrm='This reward is still locked.';
  end;
  begin
    perform public.arcade_v8_season('claim',tier=>1);
    assert false,'Account coin claim requires a wallet';
  exception when raise_exception then assert sqlerrm='Open your account wallet in the shop to claim coins.';
  end;
  perform public.arcade_v8_wallet('open');
  perform public.arcade_v8_season('claim',tier=>1);
  perform public.arcade_v8_season('claim',tier=>1);
  assert public.arcade_v8_wallet()->>'balance'='25';
  perform public.arcade_v8_season('claim',tier=>2);
  perform public.arcade_v8_season('claim',tier=>2);
  assert jsonb_array_length(public.arcade_inbox())=1;
  assert public.arcade_inbox()->0->>'item'='ice';
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.arcade_v8_season()->>'xp'='0';
  assert public.arcade_v8_season()->'rewards'->0->>'claimed'='false';
end;
$$;
rollback;
