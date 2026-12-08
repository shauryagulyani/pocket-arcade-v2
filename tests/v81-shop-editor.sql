begin;
do $$
declare
  owner_id uuid := gen_random_uuid();
  admin_id uuid := gen_random_uuid();
  buyer_id uuid := gen_random_uuid();
  buyer_code uuid;
  edit jsonb := '{"name":"Storm Current","description":"A themed launch listing","price":135,"featured":true,"listed":true}';
begin
  insert into auth.users(id) values(owner_id),(admin_id),(buyer_id);
  insert into public.arcade_profiles(id,username,owner,admin,pirate_token) values
    (owner_id,'ShopOwner',true,true,false),(admin_id,'ShopAdmin',false,true,false),(buyer_id,'ShopBuyer',false,false,true);
  select code into buyer_code from public.arcade_profiles where id=buyer_id;
  assert not has_table_privilege('authenticated','arcade_private.v81_shop_catalogue','update');
  assert not has_function_privilege('anon','public.arcade_v81_manage_shop(text,jsonb,integer)','execute');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',buyer_id::text,true);
  assert public.arcade_v8_wallet('open')->>'balance'='0';
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  begin
    perform public.arcade_v81_manage_shop('ocean',edit,0);
    assert false;
  exception when raise_exception then assert sqlerrm='Owner access required.'; end;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  perform public.arcade_send_gift(buyer_code,'coins',320,null);
  assert public.arcade_v81_manage_shop('ocean',edit,0)#>>'{ocean,price}'='135';
  begin
    perform public.arcade_v81_manage_shop('ocean',edit,0);
    assert false;
  exception when raise_exception then assert sqlerrm='Shop settings changed. Reload and try again.'; end;
  begin
    perform public.arcade_v81_manage_shop('captain',edit,0);
    assert false;
  exception when raise_exception then assert sqlerrm='Invalid account coin price for this item.'; end;
  execute 'set local role anon';
  assert public.arcade_v81_shop_catalogue()#>>'{ocean,name}'='Storm Current';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',buyer_id::text,true);
  begin
    perform public.arcade_v81_shop_buy('ocean',120);
    assert false;
  exception when raise_exception then assert sqlerrm='The price changed. Reload the shop to see the new price.'; end;
  assert public.arcade_v81_shop_buy('ocean',135)->>'balance'='185';
  assert public.arcade_v8_wallet('buy','sunset')->>'balance'='65';
  assert public.arcade_v81_shop_buy('ocean',135)->>'balance'='65';
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  perform public.arcade_v81_manage_shop('ocean',edit || '{"listed":false}',1);
  perform public.arcade_v81_manage_shop('gold',edit || '{"listed":false}',0);
  assert jsonb_array_length(public.arcade_v81_audit('moderation'))=3;
  perform set_config('request.jwt.claim.sub',buyer_id::text,true);
  assert public.arcade_v8_wallet('equip','ocean')#>>'{equipped,Theme}'='ocean';
  begin
    perform public.arcade_v8_wallet('buy','gold');
    assert false;
  exception when raise_exception then assert sqlerrm='This item is unavailable in the shop.'; end;
  begin
    perform public.arcade_v7_claim_cosmetic('gold');
    assert false;
  exception when raise_exception then assert sqlerrm='This item is unavailable in the shop.'; end;
  assert public.arcade_v8_wallet()->>'balance'='65';
end;
$$;
rollback;
