begin;
do $$
declare
  owner_id constant uuid := '14500000-0000-4000-8000-000000000001';
  moderator constant uuid := '14500000-0000-4000-8000-000000000002';
  draft_id constant uuid := '14500000-0000-4000-8000-000000000003';
  later_id constant uuid := '14500000-0000-4000-8000-000000000004';
  archived_id constant uuid := '14500000-0000-4000-8000-000000000005';
  details jsonb := '{"category":"event","title":"Golf weekend","message":"Play a round with friends.","changelog":true}';
  entry jsonb;
begin
  insert into auth.users(id) values (owner_id),(moderator);
  insert into public.arcade_profiles(id,username,admin,owner) values (owner_id,'NewsOwner',true,true),(moderator,'NewsAdmin',true,false);
  assert not has_table_privilege('anon','arcade_private.v8_announcements','select');
  assert not has_table_privilege('authenticated','arcade_private.v8_announcement_audit','select,insert,update,delete');
  assert not has_function_privilege('anon','public.arcade_v8_manage_announcements(text,uuid,integer,jsonb)','execute');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',moderator::text,true);
  begin
    perform public.arcade_v8_manage_announcements('save',draft_id,null,details);
    assert false,'An admin without the owner flag may not save announcements';
  exception when raise_exception then assert sqlerrm='Owner access required.';
  end;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  entry := public.arcade_v8_manage_announcements('save',draft_id,null,details);
  assert entry->>'revision'='1';
  assert public.arcade_v8_announcements()::text='[]';
  begin
    perform public.arcade_v8_manage_announcements('publish',draft_id,0);
    assert false,'Old revisions must be rejected';
  exception when raise_exception then assert sqlerrm='This announcement changed. Reload the dashboard.';
  end;
  perform public.arcade_v8_manage_announcements('publish',draft_id,1);
  perform public.arcade_v8_manage_announcements('save',later_id,null,
    details || jsonb_build_object('starts_at',now()+interval '2 hours','ends_at',now()+interval '3 hours'));
  perform public.arcade_v8_manage_announcements('publish',later_id,1);
  execute 'reset role';
  insert into arcade_private.v8_announcements(id,category,title,message,starts_at,ends_at,changelog,published)
    values (archived_id,'update','An older update','Past update.',now()-interval '2 days',now()-interval '1 day',true,true);
  execute 'set local role anon';
  entry := public.arcade_v8_announcements();
  assert jsonb_array_length(entry)=1;
  assert entry->0->>'title'='Golf weekend';
  assert (entry->0) ? 'revision';
  assert not (entry->0) ? 'updated_at';
  assert jsonb_array_length(public.arcade_v8_announcements('changelog'))=2;
  execute 'set local role authenticated';
  perform public.arcade_v8_manage_announcements('unpublish',draft_id,2);
  assert public.arcade_v8_announcements()::text='[]';
  assert public.arcade_v8_announcements('changelog')->0->>'title'='An older update';
  execute 'reset role';
  assert (select count(*) from arcade_private.v8_announcement_audit where announcement=draft_id)=3;
end;
$$;
rollback;
