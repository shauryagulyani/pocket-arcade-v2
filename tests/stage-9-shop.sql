-- Apply Stage 9.2 through 9.4 to an isolated copy of the Stage 8.3 schema first.
begin;

do $$
declare
  admin_id constant uuid := '9c000000-0000-4000-8000-000000000001';
  mod_id constant uuid := '9c000000-0000-4000-8000-000000000002';
  player_id constant uuid := '9c000000-0000-4000-8000-000000000003';
  claim jsonb;
begin
  insert into auth.users(id) values (admin_id),(mod_id),(player_id);
  insert into public.arcade_profiles(id,username,admin,owner) values
    (admin_id,'ShopOwner',true,true),(mod_id,'ShopModerator',true,false),(player_id,'ShopPlayer',false,false);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',mod_id::text,true);
  perform public.arcade_gift_by_name('ShopPlayer','coins',150,null);
  perform public.arcade_gift_by_name('ShopPlayer','item',null,'ocean');
  perform public.arcade_gift_by_name('ShopPlayer','pirate_token',null,null);
  perform public.arcade_admin_by_name('ShopPlayer','blacklist');

  perform set_config('request.jwt.claim.sub',player_id::text,true);
  assert public.arcade_profile()->>'token_blacklisted'='true';
  assert public.arcade_profile()->>'pirate_token'='true';
  claim := public.arcade_v7_claim_cosmetic('chestgold');
  assert claim->>'item'='chestgold';
  assert public.arcade_v7_claim_cosmetic('chestgold')->>'id'=claim->>'id';
  assert jsonb_array_length(public.arcade_inbox())=3;

  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  assert public.arcade_profile()->>'owner'='true';
  perform public.arcade_admin_by_name('ShopPlayer','remove');
  perform set_config('request.jwt.claim.sub',player_id::text,true);
  begin
    perform public.arcade_v7_claim_cosmetic('chestice');
    assert false, 'Revoked token allowed a new claim';
  exception when raise_exception then
    assert sqlerrm='An active Pirate Token is required.';
  end;
  assert jsonb_array_length(public.arcade_inbox())=3;

  perform set_config('request.jwt.claim.sub',mod_id::text,true);
  perform public.arcade_gift_by_name('ShopPlayer','pirate_token',null,null);
  perform public.arcade_admin_by_name('ShopPlayer','ban','Test suspension',1);
  perform set_config('request.jwt.claim.sub',player_id::text,true);
  begin
    perform public.arcade_v7_claim_cosmetic('chestice');
    assert false, 'Suspended account was allowed to claim';
  exception when raise_exception then
    assert sqlerrm like '%banned%';
  end;
end;
$$;
rollback;
