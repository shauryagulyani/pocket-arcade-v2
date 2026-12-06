begin;
do $$
declare
  owner_id constant uuid := '10b00000-0000-4000-8000-000000000001';
  player_id constant uuid := '10b00000-0000-4000-8000-000000000002';
  admin_id constant uuid := '10b00000-0000-4000-8000-000000000003';
  approved constant jsonb := '{"coins":120,"items":["gold","ice","ice"],"reason":"Verified staging transaction record."}';
  result jsonb;
begin
  insert into auth.users(id) values (owner_id),(player_id),(admin_id);
  insert into public.arcade_profiles(id,username,owner,admin) values
    (owner_id,'LegacyOwner',true,true),(player_id,'LegacyPlayer',false,false),(admin_id,'LegacyAdmin',false,true);
  insert into public.arcade_gifts(recipient_id,sender_id,kind,amount) values (player_id,owner_id,'coins',200);
  insert into public.arcade_gifts(recipient_id,sender_id,kind,item) values (player_id,owner_id,'item','ice');

  assert not has_table_privilege('authenticated','arcade_private.v8_legacy_wallet_reviews','select,insert,update,delete');
  assert not has_function_privilege('anon','public.arcade_v8_legacy_wallet(text,text,jsonb)','execute');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  assert public.arcade_v8_legacy_wallet()->>'reviewed'='false';
  begin
    perform public.arcade_v8_legacy_wallet('credit','LegacyPlayer',approved);
    assert false,'Owner permission required';
  exception when raise_exception then assert sqlerrm='Owner access required.';
  end;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  begin
    perform public.arcade_v8_legacy_wallet('credit','LegacyPlayer',approved);
    assert false,'Account wallet must be open';
  exception when raise_exception then assert sqlerrm='The player needs to open their account wallet first.';
  end;

  perform set_config('request.jwt.claim.sub',player_id::text,true);
  perform public.arcade_v8_wallet('open');
  begin
    perform public.arcade_v8_legacy_wallet('inspect','LegacyPlayer');
    assert false,'Private evidence should remain visible only to the owner';
  exception when raise_exception then assert sqlerrm='Owner access required.';
  end;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  result := public.arcade_v8_legacy_wallet('inspect','legacyplayer');
  assert result->>'deviceGiftTotal'='200' and result->>'opened'='true' and result->>'reviewed'='false';
  result := public.arcade_v8_legacy_wallet('credit','LegacyPlayer',approved);
  assert result->>'coins'='120' and result->'items'='["gold","ice"]'::jsonb;
  assert public.arcade_v8_legacy_wallet('credit','LegacyPlayer',approved)->>'coins'='120';
  begin
    perform public.arcade_v8_legacy_wallet('credit','LegacyPlayer',approved || '{"coins":125}');
    assert false,'Review can only be completed once';
  exception when raise_exception then assert sqlerrm='This account already has a completed legacy review.';
  end;

  perform set_config('request.jwt.claim.sub',player_id::text,true);
  result := public.arcade_v8_legacy_wallet();
  assert result->>'coins'='120' and result->>'reviewed'='true' and not (result ? 'reason');
  assert public.arcade_v8_wallet()->>'balance'='120';
  assert public.arcade_v8_wallet()->'owned'='["gold","ice"]'::jsonb;
  assert jsonb_array_length(public.arcade_inbox())=3;
end;
$$;
rollback;
