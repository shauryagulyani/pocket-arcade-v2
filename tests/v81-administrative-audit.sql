begin;
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  bc uuid;
  ac uuid;
  feed jsonb;
  more jsonb;
begin
  insert into auth.users(id) values(a),(b);
  insert into public.arcade_profiles(id,username,admin,owner)
    values(a,'AuditOwnerTest',true,true),(b,'AuditPlayerTest',false,false);
  select code into bc from public.arcade_profiles where id=b;
  select code into ac from public.arcade_profiles where id=a;
  insert into public.arcade_gifts (sender_id,recipient_id,kind,amount) values(a,b,'coins',20);
  assert not has_table_privilege('authenticated','arcade_private.v81_audit_feed','select');
  assert not has_function_privilege('anon','public.arcade_v81_audit(text,timestamptz,text)','execute');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',b::text,true);
  begin
    perform public.arcade_v81_audit();
    assert false;
  exception when raise_exception then assert sqlerrm='Owner access required.'; end;
  perform public.arcade_v7_progress('claim');
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform public.arcade_send_gift(ac,'coins',100,null);
  perform public.arcade_gift_by_name('AuditPlayerTest','item',null,'ice');
  perform public.arcade_gift_by_name('AuditPlayerTest','pirate_token',null,null);
  feed:=public.arcade_v81_audit('gifts');
  assert jsonb_array_length(feed)=3;
  assert exists(select 1 from jsonb_array_elements(feed) x where x->>'target'='AuditOwnerTest' and x->>'detail'='100 coins');
  assert exists(select 1 from jsonb_array_elements(feed) x where x->>'detail'='ice');
  assert (public.arcade_v81_audit('moderation')->0->>'action')='give';
  execute 'reset role';
  insert into public.arcade_admin_log(actor,target,action,reason)
    select a,b,'sample','Record '||n from generate_series(1,32) n;
  execute 'set local role authenticated';
  feed:=public.arcade_v81_audit('moderation');
  assert jsonb_array_length(feed)=25;
  more:=public.arcade_v81_audit('moderation',(feed->24->>'created_at')::timestamptz,feed->24->>'key');
  assert jsonb_array_length(more)=8;
  assert not exists(select 1 from jsonb_array_elements(feed) x join jsonb_array_elements(more) y on x->>'key'=y->>'key');
end;
$$;
rollback;
