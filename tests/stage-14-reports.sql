begin;
do $$
<<stage_report>>
declare
  a constant uuid := '14000000-0000-4000-8000-000000000001';
  b constant uuid := '14000000-0000-4000-8000-000000000002';
  owner_id constant uuid := '14000000-0000-4000-8000-000000000003';
  report uuid;
begin
  insert into auth.users(id) values (a),(b),(owner_id);
  insert into public.arcade_profiles(id,username,admin,owner) values
    (a,'ReportA',false,false),(b,'ReportB',true,false),(owner_id,'ReportOwner',true,true);
  assert not has_table_privilege('authenticated','arcade_private.v8_bug_reports','select,insert,update,delete');
  assert not has_function_privilege('anon','public.arcade_v8_report(text,uuid,jsonb)','execute');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',a::text,true);
  report := (public.arcade_v8_report('submit',fields=>
    '{"game":"golf-courses","category":"controls","description":"The pause button overlaps the power slider.","steps":"Rotate the view.","version":"8.0-preview","device":"compact"}')->>'id')::uuid;
  assert public.arcade_v8_report()->0->>'status'='new';
  assert public.arcade_v8_report()->0->>'username' is null;
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.arcade_v8_report()='[]'::jsonb;
  begin
    perform public.arcade_v8_report('review');
    assert false,'Administrators cannot use the owner report queue';
  exception when raise_exception then assert sqlerrm='Owner access required.';
  end;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  assert public.arcade_v8_report('review')->0->>'username'='ReportA';
  assert public.arcade_v8_report('status',report,'{"status":"confirmed","reason":"Seen at 390px."}')->>'status'='confirmed';
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.arcade_v8_report()->0->>'status'='confirmed';
  execute 'reset role';
  assert (select count(*) from arcade_private.v8_bug_audit where v8_bug_audit.report=stage_report.report)=1;
end;
$$;
rollback;
