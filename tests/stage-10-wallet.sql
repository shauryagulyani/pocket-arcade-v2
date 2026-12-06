-- Run after the Stage 10 account wallet migration in an isolated database.
begin;
do $$
declare
  a constant uuid := '10a00000-0000-4000-8000-000000000001';
  b constant uuid := '10a00000-0000-4000-8000-000000000002';
  player_code uuid;
begin
  insert into auth.users(id) values (a),(b);
  insert into public.arcade_profiles(id,username,admin)
    values (a,'WalletA',true),(b,'WalletB',false);
  select code into player_code from public.arcade_profiles where id=b;
  insert into public.arcade_gifts (recipient_id,sender_id,kind,amount) values (b,a,'coins',50);
  assert not has_table_privilege('authenticated','arcade_private.v8_wallet_entries','select,insert,update,delete');
  assert not has_function_privilege('anon','public.arcade_v8_wallet(text,text,text)','execute');

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.arcade_v8_wallet()->>'opened'='false';
  assert public.arcade_v8_wallet('open')->>'balance'='0';
  assert public.arcade_inbox()->0->>'amount'='50';
  assert public.arcade_v7_progress('claim')->>'newClaim'='true';
  assert public.arcade_v7_progress('claim')->>'newClaim'='false';
  assert public.arcade_v8_wallet()->>'balance'='30';
  assert jsonb_array_length(public.arcade_inbox())=1;

  perform set_config('request.jwt.claim.sub',a::text,true);
  perform public.arcade_send_gift(player_code,'coins',200,null);
  perform public.arcade_send_gift(player_code,'item',null,'chestice');
  assert public.arcade_v8_wallet()->>'opened'='false';

  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.arcade_v8_wallet()->>'balance'='230';
  assert public.arcade_v8_wallet('buy','ocean')->>'balance'='110';
  assert public.arcade_v8_wallet('buy','ocean')->>'balance'='110';
  assert public.arcade_v8_wallet('equip','ocean')->'equipped'->>'Theme'='ocean';
  assert public.arcade_v8_wallet('equip','chestice')->'equipped'->>'Chest style'='chestice';
  assert public.arcade_v8_wallet('clear',category=>'Theme')->'equipped'->>'Theme' is null;
  begin
    perform public.arcade_v8_wallet('buy','gold');
    assert false, 'Overspending should be rejected';
  exception when raise_exception then
    assert sqlerrm='Not enough account coins.';
  end;
  begin
    perform public.arcade_v8_wallet('equip','captain');
    assert false, 'Setting equipment without ownership should be rejected';
  exception when raise_exception then
    assert sqlerrm='This cosmetic is outside your account locker.';
  end;
  assert public.arcade_v8_wallet()->>'balance'='110';
end;
$$;
rollback;
