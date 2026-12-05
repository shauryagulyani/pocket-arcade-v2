-- Apply Stage 9.2 through 9.5 to an isolated copy of the Stage 8.3 schema first.
begin;

do $$
declare
  a constant uuid := '9d000000-0000-4000-8000-000000000001';
  b constant uuid := '9d000000-0000-4000-8000-000000000002';
  data constant jsonb := '{"format":1, "games":{"motoLevel":3,"parkingmaster":{"unlocked":2,"stars":{"0":2}}}}';
begin
  insert into auth.users(id) values (a),(b);
  insert into public.arcade_profiles(id,username) values (a,'SaveA'),(b,'SaveB');
  assert not has_table_privilege('authenticated','arcade_private.v7_saves','select,update,insert,delete');
  assert not has_function_privilege('anon','public.arcade_v7_save(text,jsonb,integer)','execute');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.arcade_v7_save()->>'revision'='0';
  assert public.arcade_v7_save('put',data,0)->>'revision'='1';
  assert public.arcade_v7_save()->'payload'=data;
  begin
    perform public.arcade_v7_save('put',data,0);
    assert false, 'Backup overwrote a stale revision';
  exception when raise_exception then
    assert sqlerrm like 'Your cloud save changed%';
  end;
  begin
    perform public.arcade_v7_save('put',data || '{"wallet":{"coins":10000}}',1);
    assert false, 'Wallet data was accepted';
  exception when raise_exception then
    assert sqlerrm='Invalid Pocket Arcade save.';
  end;
  begin
    perform public.arcade_v7_save('put','{"format":1,"games":{"g2048":{"admin":true}}}',1);
    assert false, 'Account properties were accepted';
  exception when raise_exception then
    assert sqlerrm='Invalid game data.';
  end;
  assert public.arcade_v7_save('put',data,1)->>'revision'='2';
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.arcade_v7_save()->>'revision'='0';
  assert public.arcade_v7_save('put','{"format":1,"games":{"motoLevel":1}}',0)->>'revision'='1';
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.arcade_v7_save()->'payload'=data;
end;
$$;
rollback;
