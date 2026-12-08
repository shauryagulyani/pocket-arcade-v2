begin;
do $$
declare
  o constant uuid := '81200000-0000-4000-8000-000000000001';
  p constant uuid := '81200000-0000-4000-8000-000000000002';
  m constant uuid := '81200000-0000-4000-8000-000000000003';
  request_key constant uuid := '81200000-0000-4000-8000-000000000004';
  code uuid;
  mod_code uuid;
  reply jsonb;
begin
  insert into auth.users(id) values(o),(p),(m);
  insert into public.arcade_profiles(id,username,admin,owner) values(o,'DirectoryOwner',true,true),(p,'DirectoryPlayer',false,false),(m,'DirectoryStaff',true,false);
  select u.code into code from public.arcade_profiles u where u.id=p;
  select u.code into mod_code from public.arcade_profiles u where u.id=m;
  assert not has_function_privilege('anon','public.arcade_v81_owner_players(text,text,uuid,integer,text,uuid)','execute');
  assert not has_table_privilege('authenticated','public.arcade_admin_log','select,insert,update,delete');
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',p::text,true);
  perform public.arcade_v8_wallet('open');
  begin
    perform public.arcade_v81_owner_players('search','directory');
    assert false,'A player cannot search the private directory';
  exception when raise_exception then assert sqlerrm='Owner access required.';
  end;
  perform set_config('request.jwt.claim.sub',m::text,true);
  begin
    perform public.arcade_v81_owner_players('remove-coins',player_code=>code,amount=>25,reason=>'Test correction',request_id=>request_key);
    assert false,'An administrator is not automatically a wallet auditor';
  exception when raise_exception then assert sqlerrm='Owner access required.';
  end;
  perform public.arcade_admin_player(code,'give','Previous permission preserved');
  perform set_config('request.jwt.claim.sub',o::text,true);
  perform public.arcade_send_gift(code,'coins',200,null);
  assert jsonb_array_length(public.arcade_v81_owner_players('search','DIRECTORY'))=3;
  reply:=public.arcade_v81_owner_players('details',player_code=>code);
  assert reply->>'coins'='200' and reply->>'pirate_token'='true';
  assert jsonb_array_length(reply->'audit')=1;
  begin
    perform public.arcade_v81_owner_players('remove-coins',player_code=>mod_code,amount=>1,reason=>'Test correction',request_id=>request_key);
    assert false,'Staff wallets are protected';
  exception when raise_exception then assert sqlerrm='Staff wallets are protected.';
  end;
  begin
    perform public.arcade_v81_owner_players('remove-coins',player_code=>code,amount=>201,reason=>'Test correction',request_id=>request_key);
    assert false,'Wallets cannot go negative';
  exception when raise_exception then assert sqlerrm='This wallet has fewer coins than the requested amount.';
  end;
  reply:=public.arcade_v81_owner_players('remove-coins',player_code=>code,amount=>25,reason=>'Test correction',request_id=>request_key);
  assert reply->>'coins'='175' and jsonb_array_length(reply->'audit')=2;
  reply:=public.arcade_v81_owner_players('remove-coins',player_code=>code,amount=>25,reason=>'Test correction',request_id=>request_key);
  assert reply->>'coins'='175' and jsonb_array_length(reply->'audit')=2;
  perform set_config('request.jwt.claim.sub',p::text,true);
  assert public.arcade_v8_wallet()->>'balance'='175';
end;
$$;
rollback;
