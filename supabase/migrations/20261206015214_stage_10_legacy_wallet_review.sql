begin;

create table if not exists arcade_private.v8_legacy_wallet_reviews (
  player uuid primary key references public.arcade_profiles(id) on delete cascade,
  actor uuid references public.arcade_profiles(id) on delete set null,
  coins integer not null check (coins between 0 and 10000),
  items text[] not null check (cardinality(items)<=16),
  reason text not null check (length(reason) between 10 and 250),
  reviewed_at timestamptz not null default clock_timestamp()
);
alter table arcade_private.v8_legacy_wallet_reviews enable row level security;
revoke all on arcade_private.v8_legacy_wallet_reviews from public,anon,authenticated;
create index if not exists v8_legacy_wallet_reviews_actor on arcade_private.v8_legacy_wallet_reviews(actor);

create or replace function public.arcade_v8_legacy_wallet(
  action text default 'receipt', username text default null, details jsonb default '{}'
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  recipient public.arcade_profiles;
  receipt arcade_private.v8_legacy_wallet_reviews;
  credits integer;
  cosmetic_ids text[];
  verified_reason text;
  opened boolean;
begin
  perform arcade_private.require_username();
  if action='receipt' then
    select * into receipt from arcade_private.v8_legacy_wallet_reviews where player=who;
    return jsonb_build_object('reviewed',found,'coins',receipt.coins,'items',receipt.items,'reviewedAt',receipt.reviewed_at);
  end if;
  if action is null or action not in ('inspect','credit') then raise exception 'Unknown review action.'; end if;
  if not exists (select 1 from public.arcade_profiles where id=who and owner) then raise exception 'Owner access required.'; end if;
  select * into recipient from public.arcade_profiles p
    where lower(p.username collate "C")=lower(btrim($2) collate "C")
    and coalesce(p.banned_until<=now(),true);
  if not found then raise exception 'Player unavailable.'; end if;
  if action='credit' then
    perform 1 from arcade_private.v8_wallets where player=recipient.id for update;
    if not found then raise exception 'The player needs to open their account wallet first.'; end if;
    if jsonb_typeof(details) is distinct from 'object' or octet_length(details::text)>3000
      or details - array['coins','items','reason'] <> '{}'
      or jsonb_typeof(details->'coins') is distinct from 'number'
      or coalesce(details->>'coins','') !~ '^[0-9]{1,5}$'
      or jsonb_typeof(details->'items') is distinct from 'array'
      or jsonb_typeof(details->'reason') is distinct from 'string' then
      raise exception 'Invalid review details.';
    end if;
    credits := (details->>'coins')::integer;
    verified_reason := btrim(details->>'reason');
    select coalesce(array_agg(distinct item order by item),'{}') into cosmetic_ids
      from jsonb_array_elements_text(details->'items') as items(item);
    if credits>10000 or length(verified_reason) not between 10 and 250
       or jsonb_array_length(details->'items')>16
       or exists (select 1 from jsonb_array_elements(details->'items') i where jsonb_typeof(i)<>'string')
       or exists (select 1 from unnest(cosmetic_ids) i where i not in (
         'ocean','forest','sunset','mono','gold','ice','violet','lime','captain','champion','rider','space',
         'chestgold','chestice','chestviolet','chestgreen'))
       or (credits=0 and cardinality(cosmetic_ids)=0) then raise exception 'Invalid review details.'; end if;

    insert into arcade_private.v8_legacy_wallet_reviews (player,actor,coins,items,reason)
      values (recipient.id,who,credits,cosmetic_ids,verified_reason)
      on conflict (player) do nothing returning * into receipt;
    if found then
      if credits>0 then
        insert into public.arcade_gifts(recipient_id,sender_id,kind,amount) values (recipient.id,who,'coins',credits);
      end if;
      insert into public.arcade_gifts(recipient_id,sender_id,kind,item)
        select recipient.id,who,'item',i.id from unnest(cosmetic_ids) i(id)
        where not exists (select 1 from public.arcade_gifts g where g.recipient_id=recipient.id and g.kind='item' and g.item=i.id)
          and not exists (select 1 from arcade_private.v8_wallet_entries e where e.player=recipient.id and e.item=i.id);
    else
      select * into receipt from arcade_private.v8_legacy_wallet_reviews where player=recipient.id;
      if receipt.coins is distinct from credits or receipt.items is distinct from cosmetic_ids
        or receipt.reason is distinct from verified_reason then raise exception 'This account already has a completed legacy review.'; end if;
    end if;
  else
    select * into receipt from arcade_private.v8_legacy_wallet_reviews where player=recipient.id;
  end if;
  select exists (select 1 from arcade_private.v8_wallets where player=recipient.id) into opened;
  return jsonb_build_object('username',recipient.username,'opened',opened,'reviewed',receipt.player is not null,
    'coins',receipt.coins,'items',receipt.items,'reviewedAt',receipt.reviewed_at,'reason',receipt.reason,
    'deviceGiftTotal',(select coalesce(sum(g.amount),0) from public.arcade_gifts g
      where g.recipient_id=recipient.id and g.kind='coins' and not exists (
        select 1 from arcade_private.v8_wallet_entries e where e.gift=g.id)),
    'recordedItems',(select coalesce(jsonb_agg(distinct g.item),'[]') from public.arcade_gifts g
      where g.recipient_id=recipient.id and g.kind='item'));
end;
$$;

revoke all on function public.arcade_v8_legacy_wallet(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.arcade_v8_legacy_wallet(text,text,jsonb) to authenticated;

commit;
