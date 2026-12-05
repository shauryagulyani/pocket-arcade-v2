begin;
create table if not exists arcade_private.v7_token_claims (
  player uuid references public.arcade_profiles(id) on delete cascade,
  item text not null,
  gift uuid not null references public.arcade_gifts(id) on delete cascade,
  primary key (player,item)
);
alter table arcade_private.v7_token_claims enable row level security;
revoke all on arcade_private.v7_token_claims from public, anon, authenticated;

create or replace function public.arcade_v7_claim_cosmetic(item_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  account public.arcade_profiles;
  gift_id uuid;
begin
  perform public.arcade_assert_active();
  if item_id is null or item_id not in ('ocean','forest','sunset','mono','gold','ice','violet','lime',
    'captain','champion','rider','space','chestgold','chestice','chestviolet','chestgreen') then
    raise exception 'Unknown cosmetic.';
  end if;
  select * into account from public.arcade_profiles where id=who for update;
  if not found or not account.pirate_token or account.banned_until>clock_timestamp() then
    raise exception 'An active Pirate Token is required.';
  end if;
  -- The blacklist applies to token rolls. An explicit revocation disables shop claims.
  select c.gift into gift_id from arcade_private.v7_token_claims c where c.player=who and c.item=item_id;
  if not found then
    insert into public.arcade_gifts (recipient_id,sender_id,kind,item)
      values (who,who,'item',item_id) returning id into gift_id;
    insert into arcade_private.v7_token_claims (player,item,gift) values (who,item_id,gift_id);
  end if;
  return jsonb_build_object('id',gift_id,'kind','item','item',item_id);
end;
$$;
revoke all on function public.arcade_v7_claim_cosmetic(text) from public,anon,authenticated;
grant execute on function public.arcade_v7_claim_cosmetic(text) to authenticated;
commit;
