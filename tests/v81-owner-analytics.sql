begin;
do $$
declare
  owner_id uuid := gen_random_uuid();
  admin_id uuid := gen_random_uuid();
  player_id uuid := gen_random_uuid();
  player_code uuid;
  insight jsonb;
begin
  insert into auth.users(id) values(owner_id),(admin_id),(player_id);
  insert into public.arcade_profiles(id,username,owner,admin,created_at) values
    (owner_id,'InsightOwner',true,true,now()),(admin_id,'InsightAdmin',false,true,now()-interval '8 days'),
    (player_id,'InsightPlayer',false,false,now());
  select code into player_code from public.arcade_profiles where id=player_id;
  insert into arcade_private.v8_turn_results(lobby,game,host,guest,outcome,finished_at) values
    (gen_random_uuid(),'shootout',owner_id,player_id,0,now()-interval '1 hour'),
    (gen_random_uuid(),'moto',owner_id,player_id,1,now()-interval '8 days');
  assert not has_function_privilege('anon','public.arcade_v81_owner_analytics(integer)','execute');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  begin
    perform public.arcade_v81_owner_analytics();
    assert false;
  exception when raise_exception then assert sqlerrm='Owner access required.'; end;
  perform set_config('request.jwt.claim.sub',player_id::text,true);
  begin
    perform public.arcade_v81_owner_analytics();
    assert false;
  exception when raise_exception then assert sqlerrm='Owner access required.'; end;
  perform public.arcade_v8_wallet('open');
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  perform public.arcade_send_gift(player_code,'coins',140,null);
  perform set_config('request.jwt.claim.sub',player_id::text,true);
  perform public.arcade_v81_shop_buy('ocean',120);
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  insight := public.arcade_v81_owner_analytics();
  assert insight#>>'{totals,profiles}'='2';
  assert insight#>>'{totals,wallets}'='1';
  assert insight#>>'{totals,matches}'='1';
  assert insight#>>'{totals,gifts}'='1';
  assert insight#>>'{totals,spent}'='120';
  assert insight#>>'{games,0,game}'='shootout';
  assert insight#>>'{games,0,draws}'='1';
  assert jsonb_array_length(insight->'daily')=7;
  assert insight::text not like '%InsightPlayer%';
  assert public.arcade_v81_owner_analytics(14)#>>'{totals,matches}'='2';
  assert public.arcade_v81_owner_analytics(14)#>>'{totals,profiles}'='3';
  begin
    perform public.arcade_v81_owner_analytics(0);
    assert false;
  exception when raise_exception then assert sqlerrm='Choose a 7 or 14 day reporting window.'; end;
end;
$$;
rollback;
