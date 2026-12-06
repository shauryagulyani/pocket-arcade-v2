-- Run after Stage 9.5 and the Stage 10 cloud preferences migration.
begin;
do $$
declare
  a constant uuid := '10000000-0000-4000-8000-000000000001';
  b constant uuid := '10000000-0000-4000-8000-000000000002';
  v7 constant jsonb := '{"format":1,"games":{"motoLevel":3}}';
  v8 constant jsonb := '{"format":2,"games":{"motoLevel":4},"preferences":{"theme":"ocean","accent":"","sound":true,"hiddenGames":[],"favourites":["moto"],"recent":["moto"],"buildControls":{"keyboard":{"binds":{"jump":["KeyJ",""]}},"controller":{"binds":{"gameplay":{"jump":0}}}}}}';
begin
  insert into auth.users(id) values (a),(b);
  insert into public.arcade_profiles(id,username) values (a,'V8SaveA'),(b,'V8SaveB');
  assert not has_table_privilege('authenticated','arcade_private.v8_save_preferences','select,update,insert,delete');
  assert not has_function_privilege('anon','public.arcade_v8_save(text,jsonb,integer)','execute');

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', a::text, true);
  assert public.arcade_v7_save('put',v7,0)->>'revision' = '1';
  assert public.arcade_v8_save()->'payload' = v7;
  assert public.arcade_v8_save('put',v8,1)->>'revision' = '2';
  assert public.arcade_v8_save()->'payload' = v8;
  assert public.arcade_v7_save()->'payload' = '{"format":1,"games":{"motoLevel":4}}'::jsonb;

  begin
    perform public.arcade_v8_save('put',jsonb_set(v8,'{preferences,theme}','"forest"'),1);
    assert false, 'Stale write succeeded';
  exception when raise_exception then
    assert sqlerrm like 'Your cloud save changed%';
  end;
  assert public.arcade_v8_save()->'payload' = v8;

  begin
    perform public.arcade_v8_save('put',v8 || '{"wallet":{"coins":10000}}',2);
    assert false, 'Wallet escaped save validation';
  exception when raise_exception then
    assert sqlerrm = 'Invalid arcade preferences.';
  end;

  perform set_config('request.jwt.claim.sub', b::text, true);
  assert public.arcade_v8_save()->>'revision' = '0';
  assert public.arcade_v8_save()->'payload' = 'null'::jsonb;
end;
$$;
rollback;
