-- Isolated database only. Every player and reward in this suite is rolled back.
begin;
do $$
declare
  owner_id uuid := gen_random_uuid();
  player uuid := gen_random_uuid();
  peer uuid := gen_random_uuid();
  player_code uuid;
  request uuid := gen_random_uuid();
  week date := date_trunc('week',now() at time zone 'UTC')::date;
  result jsonb;
begin
  insert into auth.users(id) values(owner_id),(player),(peer);
  insert into public.arcade_profiles(id,username,admin,owner) values
    (owner_id,'V82GiftOwner',true,true),(player,'V82GiftPlayer',false,false),(peer,'V82GiftPeer',false,false);
  select code into player_code from public.arcade_profiles where id=player;

  assert not has_function_privilege('anon','public.arcade_v82_gift(text,uuid,text,integer,text)','execute');
  assert not has_function_privilege('authenticated','arcade_private.v82_take_budget(uuid,text,integer,interval)','execute');
  assert not has_table_privilege('authenticated','arcade_private.v82_gift_receipts','select,insert,update,delete');
  assert not has_table_privilege('authenticated','arcade_private.v82_budget','select,insert,update,delete');
  assert (select relrowsecurity from pg_class where oid='arcade_private.v82_budget'::regclass);
  assert (select relrowsecurity from pg_class where oid='arcade_private.v82_gift_receipts'::regclass);

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',player::text,true);
  begin
    perform public.arcade_v82_gift('V82GiftPlayer',request,'coins',50,null);
    assert false, 'Only administrators can issue gifts';
  exception when raise_exception then assert sqlerrm='Admin access required'; end;
  begin
    perform public.arcade_profile_title('champion');
    assert false, 'A verified entitlement is required';
  exception when raise_exception then assert sqlerrm='This title is outside your account locker.'; end;
  begin
    perform public.arcade_rank_publish('parkingmaster','all',week,37);
    assert false, 'Impossible parking score';
  exception when raise_exception then assert sqlerrm like 'Score is outside%'; end;
  begin
    perform public.arcade_rank_publish('mtb-downhill','all',week,40);
    assert false, 'Offline MTB has no ranking RPC';
  exception when raise_exception then assert sqlerrm='Unknown game'; end;
  assert public.arcade_v8_wallet('open')->>'balance'='0';
  assert public.arcade_v7_progress('claim')->>'newClaim'='true';
  assert public.arcade_v7_progress('claim')->>'newClaim'='false';

  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  result:=public.arcade_v82_gift('V82GiftPlayer',request,'coins',50,null);
  assert result ? 'id';
  assert public.arcade_v82_gift('v82giftplayer',request,'coins',50,null)=result;
  begin
    perform public.arcade_v82_gift('V82GiftPlayer',request,'coins',51,null);
    assert false, 'Idempotency keys bind the request to the original gift';
  exception when raise_exception then assert sqlerrm='Gift request already used for a different gift.'; end;
  perform public.arcade_v82_gift(player_code::text,gen_random_uuid(),'item',null,'champion');
  assert jsonb_array_length(public.arcade_v81_audit('gifts'))=2;

  perform set_config('request.jwt.claim.sub',player::text,true);
  assert public.arcade_v8_wallet()->>'balance'='80';
  assert public.arcade_v8_wallet('equip','champion')->'equipped'->>'Title'='champion';
  perform public.arcade_profile_title(null);
  assert public.arcade_profile()->>'title'='champion';
  for i in 1..16 loop
    perform public.arcade_rank_publish('memory','weekly',week,9+i);
  end loop;
  begin
    perform public.arcade_rank_publish('memory','weekly',week,8);
    assert false, 'The per-player score budget must apply to retried submissions';
  exception when raise_exception then assert sqlerrm like 'Too many score%'; end;
  assert public.arcade_v7_rank_list('memory','weekly')->0->>'score'='10';
  perform set_config('request.jwt.claim.sub',peer::text,true);
  perform public.arcade_rank_publish('memory','weekly',week,8);

  execute 'reset role';
  insert into arcade_private.v82_budget(player,operation,started_at,tally)
    values(peer,'token-roll',clock_timestamp(),300);
  execute 'set local role authenticated';
  assert public.arcade_token_roll()->>'limited'='true';
  assert public.arcade_token_roll()->>'pirate_token'='false';
  execute 'reset role';
  assert (select last_token_roll is null from public.arcade_profiles where id=peer);
end;
$$;
rollback;
