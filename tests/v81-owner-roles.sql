begin;
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  d uuid := gen_random_uuid();
  bc uuid;
  cc uuid;
  dc uuid;
begin
  insert into auth.users(id) values(a),(b),(c),(d);
  insert into public.arcade_profiles(id,username,owner,admin) values
    (a,'FixtureOwner',true,true),(b,'FixtureLegacy',false,true),(c,'FixtureStaff',false,false),(d,'FixtureMember',false,false);
  select code into bc from public.arcade_profiles where id=b;
  select code into cc from public.arcade_profiles where id=c;
  select code into dc from public.arcade_profiles where id=d;
  assert not has_function_privilege('anon','public.arcade_v81_staff(text,uuid,text,text,text,integer,text)','execute');
  assert not has_table_privilege('authenticated','arcade_private.v81_staff_roles','select,insert,update,delete');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',b::text,true);
  begin
    perform public.arcade_v81_staff('set',cc,'admin','player','Unauthorized change');
    assert false;
  exception when raise_exception then assert sqlerrm='Owner access required.'; end;
  perform public.arcade_admin_player(dc,'ban','Existing admin suspension',7);
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.arcade_v81_staff('inspect',bc)->>'role'='protected-admin';
  begin
    perform public.arcade_v81_staff('set',bc,'player','protected-admin','This must fail');
    assert false;
  exception when raise_exception then assert sqlerrm='This staff role is protected.'; end;
  assert public.arcade_v81_staff('set',cc,'moderator','player','Fixture supervisor')->>'role'='moderator';
  perform set_config('request.jwt.claim.sub',c::text,true);
  assert public.arcade_v81_staff()->>'moderator'='true';
  begin
    perform public.arcade_v81_staff('lift',dc,reason=>'Attempt to lift admin action');
    assert false;
  exception when raise_exception then assert sqlerrm='An administrator must change this suspension.'; end;
  begin
    perform public.arcade_send_gift(dc,'coins',20,null);
    assert false;
  exception when raise_exception then assert sqlerrm='Admin access required'; end;
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform public.arcade_admin_player(dc,'unban','Test finished');
  perform set_config('request.jwt.claim.sub',c::text,true);
  assert public.arcade_v81_staff('suspend',reason=>'Fixture temporary suspension',days=>2,player_name=>'fixturemember')->>'suspended'='true';
  assert public.arcade_v81_staff('lift',dc,reason=>'Fixture suspension lifted')->>'suspended'='false';
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.arcade_v81_staff('set',cc,'admin','moderator','Fixture promotion')->>'role'='admin';
  perform set_config('request.jwt.claim.sub',c::text,true);
  assert public.arcade_send_gift(dc,'coins',20,null)->>'id' is not null;
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.arcade_v81_staff('set',cc,'player','admin','Fixture revocation')->>'role'='player';
  execute 'reset role';
  assert (select count(*) from public.arcade_admin_log where target=c and action='staff-role')=3;
  assert (select admin from public.arcade_profiles where id=b);
  assert (select not admin from public.arcade_profiles where id=c);
end;
$$;
rollback;
