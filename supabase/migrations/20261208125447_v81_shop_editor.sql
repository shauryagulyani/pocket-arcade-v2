begin;

create table arcade_private.v81_shop_catalogue (
  id text primary key,
  slot text not null check (slot in ('Theme','Accent','Title','Chest style')),
  price integer check (price between 1 and 10000),
  name text check (length(name) between 2 and 48),
  description text check (length(description) between 2 and 160),
  listed boolean not null default true,
  featured boolean not null default false,
  revision integer not null default 0
);
alter table arcade_private.v81_shop_catalogue enable row level security;
revoke all on arcade_private.v81_shop_catalogue from public,anon,authenticated;

insert into arcade_private.v81_shop_catalogue(id,price,slot,featured) values
  ('ocean',120,'Theme',false),('forest',120,'Theme',true),('sunset',120,'Theme',false),('mono',100,'Theme',false),
  ('gold',180,'Accent',false),('ice',150,'Accent',false),('violet',150,'Accent',true),('lime',150,'Accent',false),
  ('captain',null,'Title',true),('champion',200,'Title',false),('rider',150,'Title',false),('space',150,'Title',false),
  ('chestgold',null,'Chest style',true),('chestice',null,'Chest style',false),
  ('chestviolet',null,'Chest style',false),('chestgreen',null,'Chest style',false);

create or replace function public.arcade_v81_shop_catalogue()
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_object_agg(i.id,to_jsonb(i)-'id'-'slot') from arcade_private.v81_shop_catalogue i
$$;

create or replace function public.arcade_v81_manage_shop(item_id text, fields jsonb, expected_revision integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  who uuid := arcade_private.v81_require_owner();
  previous arcade_private.v81_shop_catalogue;
  updated arcade_private.v81_shop_catalogue;
begin
  if jsonb_typeof(fields) is distinct from 'object' or octet_length(fields::text)>1200
    or jsonb_typeof(fields->'listed') is distinct from 'boolean'
    or jsonb_typeof(fields->'featured') is distinct from 'boolean' then
    raise exception 'Invalid shop settings.';
  end if;
  select * into previous from arcade_private.v81_shop_catalogue where id=item_id for update;
  if not found then raise exception 'Unknown cosmetic.'; end if;
  if previous.revision is distinct from expected_revision then raise exception 'Shop settings changed. Reload and try again.'; end if;
  if (previous.price is null and nullif(fields->'price','null'::jsonb) is not null)
    or (previous.price is not null and ((fields->>'price') is null or (fields->>'price') !~ '^[0-9]{1,5}$')) then
    raise exception 'Invalid account coin price for this item.';
  end if;
  update arcade_private.v81_shop_catalogue set
    name=nullif(btrim(fields->>'name'),''), description=nullif(btrim(fields->>'description'),''),
    price=(fields->>'price')::integer, listed=(fields->>'listed')::boolean,
    featured=(fields->>'featured')::boolean, revision=previous.revision+1
  where id=item_id returning * into updated;
  insert into public.arcade_admin_log(actor,target,action,reason)
    values(who,who,'shop-settings',jsonb_build_object('item',item_id,'before',
      to_jsonb(previous)-'id'-'slot','after',to_jsonb(updated)-'id'-'slot')::text);
  return public.arcade_v81_shop_catalogue();
end;
$$;

revoke all on function public.arcade_v81_shop_catalogue(),public.arcade_v81_manage_shop(text,jsonb,integer)
  from public,anon,authenticated;
grant execute on function public.arcade_v81_shop_catalogue() to anon,authenticated;
grant execute on function public.arcade_v81_manage_shop(text,jsonb,integer) to authenticated;

create function arcade_private.v81_wallet(
  action text, item_id text, category text, expected_price integer
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  wallet arcade_private.v8_wallets;
  owned text[];
  balance bigint;
  price integer;
  slot text;
  listed boolean;
begin
  perform arcade_private.require_username();
  if action is null or action not in ('get','open','buy','equip','clear') then raise exception 'Unknown wallet action.'; end if;
  if action='open' then
    insert into arcade_private.v8_wallets (player) values (who) on conflict do nothing;
  end if;
  if action in ('buy','equip','clear') then
    select * into wallet from arcade_private.v8_wallets where player=who for update;
  else
    select * into wallet from arcade_private.v8_wallets where player=who;
  end if;
  if not found then
    if action='get' then return jsonb_build_object('opened',false); end if;
    raise exception 'Open your account wallet first.';
  end if;

  select coalesce(sum(e.change),0) into balance from arcade_private.v8_wallet_entries e where e.player=who;
  select coalesce(array_agg(s.item order by s.item),'{}') into owned from (
    select g.item from public.arcade_gifts g where g.recipient_id=who and g.kind='item'
    union select e.item from arcade_private.v8_wallet_entries e where e.player=who and e.item is not null
  ) s;
  if action in ('buy','equip') then
    select i.price,i.slot,i.listed into price,slot,listed
    from arcade_private.v81_shop_catalogue i where i.id=item_id for share;
    if not found then raise exception 'Unknown cosmetic.'; end if;
  end if;

  if action='buy' and not item_id=any(owned) then
    if not listed then raise exception 'This item is unavailable in the shop.'; end if;
    if expected_price is not null and expected_price is distinct from price then
      raise exception 'The price changed. Reload the shop to see the new price.';
    end if;
    if price is null then raise exception 'This item requires a Pirate Token or a gift in the account locker.'; end if;
    if balance<price then raise exception 'Not enough account coins.'; end if;
    insert into arcade_private.v8_wallet_entries (player,item,change) values (who,item_id,-price);
    balance := balance-price;
    owned := array_append(owned,item_id);
  elsif action='equip' then
    if not item_id=any(owned) then raise exception 'This cosmetic is outside your account locker.'; end if;
    if slot='Theme' then wallet.equipped := wallet.equipped - 'Accent'; end if;
    wallet.equipped := jsonb_set(wallet.equipped,array[slot],to_jsonb(item_id));
  elsif action='clear' then
    if category is null or category not in ('Theme','Accent','Title','Chest style') then raise exception 'Choose a cosmetic category.'; end if;
    wallet.equipped := wallet.equipped - category;
    if category='Theme' then wallet.equipped := wallet.equipped - 'Accent'; end if;
  end if;

  if action in ('equip','clear') then
    update arcade_private.v8_wallets set equipped=wallet.equipped where player=who;
    if coalesce(slot,category)='Title' then
      update public.arcade_profiles set equipped_title=wallet.equipped->>'Title' where id=who;
    end if;
  end if;
  return jsonb_build_object('opened',true,'balance',balance,'owned',owned,'equipped',wallet.equipped);
end;
$$;

revoke all on function arcade_private.v81_wallet(text,text,text,integer) from public,anon,authenticated;

create or replace function public.arcade_v8_wallet(
  action text default 'get', item_id text default null, category text default null
) returns jsonb language sql security definer set search_path='' as $$
  select arcade_private.v81_wallet(action,item_id,category,null)
$$;

create function public.arcade_v81_shop_buy(item_id text, expected_price integer)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if expected_price is null then raise exception 'An account coin price is required.'; end if;
  return arcade_private.v81_wallet('buy',item_id,null,expected_price);
end;
$$;

revoke all on function public.arcade_v81_shop_buy(text,integer) from public,anon,authenticated;
grant execute on function public.arcade_v81_shop_buy(text,integer) to authenticated;

create or replace function public.arcade_v7_claim_cosmetic(item_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  account public.arcade_profiles;
  gift_id uuid;
  listed boolean;
begin
  perform public.arcade_assert_active();
  select i.listed into listed from arcade_private.v81_shop_catalogue i where i.id=item_id for share;
  if not found then raise exception 'Unknown cosmetic.'; end if;
  select * into account from public.arcade_profiles where id=who for update;
  if not found or not account.pirate_token or account.banned_until>clock_timestamp() then
    raise exception 'An active Pirate Token is required.';
  end if;
  -- The blacklist applies to token rolls. An explicit revocation disables shop claims.
  select c.gift into gift_id from arcade_private.v7_token_claims c where c.player=who and c.item=item_id;
  if not found then
    if not listed then raise exception 'This item is unavailable in the shop.'; end if;
    insert into public.arcade_gifts (recipient_id,sender_id,kind,item)
      values (who,who,'item',item_id) returning id into gift_id;
    insert into arcade_private.v7_token_claims (player,item,gift) values (who,item_id,gift_id);
  end if;
  return jsonb_build_object('id',gift_id,'kind','item','item',item_id);
end;
$$;

commit;
