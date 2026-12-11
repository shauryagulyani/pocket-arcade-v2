begin;
do $$
declare
  owner_id uuid := gen_random_uuid();
  admin_id uuid := gen_random_uuid();
  settings jsonb := jsonb_build_object('title','Garden Practice','description','Practice on a player favourite',
    'game','snake','starts_at',now()-interval '1 hour','ends_at',now()+interval '2 hours','state','draft');
  key uuid;
begin
  insert into auth.users(id) values(owner_id),(admin_id);
  insert into public.arcade_profiles(id,username,owner,admin) values
    (owner_id,'EventOwner',true,true),(admin_id,'EventAdmin',false,true);
  assert not has_table_privilege('anon','arcade_private.v81_events','select');
  assert not has_function_privilege('anon','public.arcade_v81_manage_event(uuid,jsonb,integer)','execute');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  begin
    perform public.arcade_v81_owner_events();
    assert false;
  exception when raise_exception then assert sqlerrm='Owner access required.'; end;
  begin
    perform public.arcade_v81_manage_event(null,settings);
    assert false;
  exception when raise_exception then assert sqlerrm='Owner access required.'; end;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  key := (public.arcade_v81_manage_event(null,settings)->>'id')::uuid;
  assert public.arcade_v81_events()='[]'::jsonb;
  assert public.arcade_v81_owner_events()#>>'{0,state}'='draft';
  begin
    perform public.arcade_v81_manage_event(key,settings || '{"game":"not-in-library"}',1);
    assert false;
  exception when check_violation then null; end;
  begin
    perform public.arcade_v81_manage_event(key,settings || jsonb_build_object('ends_at',now()-interval '1 day'),1);
    assert false;
  exception when check_violation then null; end;
  assert public.arcade_v81_manage_event(key,settings || '{"state":"scheduled"}',1)->>'revision'='2';
  begin
    perform public.arcade_v81_manage_event(key,settings,1);
    assert false;
  exception when raise_exception then assert sqlerrm='Event changed. Reload and try again.'; end;
  execute 'set local role anon';
  assert public.arcade_v81_events()#>>'{0,title}'='Garden Practice';
  assert public.arcade_v81_events()#>'{0,revision}' is null;
  execute 'set local role authenticated';
  perform public.arcade_v81_manage_event(null,settings || jsonb_build_object('starts_at',now()+interval '40 days',
    'ends_at',now()+interval '41 days','state','scheduled'));
  assert jsonb_array_length(public.arcade_v81_events())=1;
  perform public.arcade_v81_manage_event(key,settings || '{"state":"archived"}',2);
  assert public.arcade_v81_events()='[]'::jsonb;
  assert public.arcade_v81_owner_events('archive')#>>'{0,state}'='archived';
  assert jsonb_array_length(public.arcade_v81_audit())=4;
end;
$$;
rollback;
