begin;

create table if not exists arcade_private.v8_wallets (
  player uuid primary key references public.arcade_profiles(id) on delete cascade,
  equipped jsonb not null default '{}',
  opened_at timestamptz not null default clock_timestamp()
);
create table if not exists arcade_private.v8_wallet_entries (
  id uuid primary key default gen_random_uuid(),
  player uuid not null references arcade_private.v8_wallets(player) on delete cascade,
  gift uuid unique,
  item text,
  change integer not null,
  created_at timestamptz not null default clock_timestamp(),
  check ((gift is not null and item is null and change between 1 and 10000)
      or (gift is null and item is not null and change between -10000 and -1)),
  unique (player,item)
);
create index if not exists v8_wallet_entries_player on arcade_private.v8_wallet_entries (player);
alter table arcade_private.v8_wallets enable row level security;
alter table arcade_private.v8_wallet_entries enable row level security;
revoke all on arcade_private.v8_wallets, arcade_private.v8_wallet_entries from public, anon, authenticated;

create or replace function arcade_private.v8_capture_coin_gift()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- This lock also serialises credits, spending and equipment updates.
  perform 1 from arcade_private.v8_wallets where player=new.recipient_id for update;
  if found then
    insert into arcade_private.v8_wallet_entries (player,gift,change)
      values (new.recipient_id,new.id,new.amount) on conflict (gift) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists v8_capture_coin_gift on public.arcade_gifts;
create trigger v8_capture_coin_gift after insert on public.arcade_gifts
for each row when (new.kind='coins') execute function arcade_private.v8_capture_coin_gift();

-- Keep historical coin gifts and item gifts visible to older clients.
create or replace function public.arcade_inbox()
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.arcade_assert_active();
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id',g.id,'kind',g.kind,'amount',g.amount,'item',g.item) order by g.created_at,g.id)
    from public.arcade_gifts g where g.recipient_id=auth.uid() and not exists (
      select 1 from arcade_private.v8_wallet_entries e where e.gift=g.id
    )), '[]'::jsonb);
end;
$$;

create or replace function public.arcade_v8_wallet(
  action text default 'get', item_id text default null, category text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  wallet arcade_private.v8_wallets;
  owned text[];
  balance bigint;
  price integer;
  slot text;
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
    select i.price,i.slot into price,slot from (values
      ('ocean',120,'Theme'),('forest',120,'Theme'),('sunset',120,'Theme'),('mono',100,'Theme'),
      ('gold',180,'Accent'),('ice',150,'Accent'),('violet',150,'Accent'),('lime',150,'Accent'),
      ('captain',null,'Title'),('champion',200,'Title'),('rider',150,'Title'),('space',150,'Title'),
      ('chestgold',null,'Chest style'),('chestice',null,'Chest style'),
      ('chestviolet',null,'Chest style'),('chestgreen',null,'Chest style')
    ) i(id,price,slot) where i.id=item_id;
    if not found then raise exception 'Unknown cosmetic.'; end if;
  end if;

  if action='buy' and not item_id=any(owned) then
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

revoke all on function arcade_private.v8_capture_coin_gift(),
  public.arcade_v8_wallet(text,text,text), public.arcade_inbox() from public, anon, authenticated;
grant execute on function public.arcade_v8_wallet(text,text,text), public.arcade_inbox() to authenticated;

commit;
