begin;
create index if not exists v81_admin_log_target on public.arcade_admin_log(target,id desc);
alter table arcade_private.v8_wallet_entries add column if not exists adjustment uuid;
create unique index if not exists v81_wallet_adjustment_key on arcade_private.v8_wallet_entries(adjustment) where adjustment is not null;
alter table arcade_private.v8_wallet_entries drop constraint if exists v8_wallet_entries_check;
alter table arcade_private.v8_wallet_entries drop constraint if exists v81_wallet_entry_type;
alter table arcade_private.v8_wallet_entries add constraint v81_wallet_entry_type check (
  (adjustment is null and (
    (gift is not null and item is null and change between 1 and 10000) or
    (gift is null and item is not null and change between -10000 and -1)))
  or (adjustment is not null and gift is null and item is null and change between -10000 and -1)
);

create or replace function public.arcade_v81_owner_players(
  action text default 'search', username_prefix text default null, player_code uuid default null,
  amount integer default null, reason text default null, request_id uuid default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  player public.arcade_profiles;
  prefix text := lower(btrim(username_prefix) collate "C");
  audit_reason text := btrim(reason);
  coins bigint;
  prior arcade_private.v8_wallet_entries;
begin
  perform arcade_private.require_username();
  if not exists (select 1 from public.arcade_profiles p where p.id=who and p.owner) then raise exception 'Owner access required.'; end if;
  if action='search' then
    if prefix is null or prefix !~ '^[a-z0-9_]{2,24}$' then raise exception 'Enter at least two username characters.'; end if;
    return (select coalesce(jsonb_agg(to_jsonb(p) order by lower(p.username collate "C")),'[]')
      from (select u.username,u.code,u.admin,u.owner,u.pirate_token,u.token_blacklisted,
        coalesce(u.banned_until>now(),false) as suspended
        from public.arcade_profiles u where starts_with(lower(u.username collate "C"),prefix)
        order by lower(u.username collate "C") limit 30) p);
  end if;
  select * into player from public.arcade_profiles p where p.code=player_code;
  if not found then raise exception 'Player unavailable.'; end if;
  if action='remove-coins' then
    if player.admin or player.owner then raise exception 'Staff wallets are protected.'; end if;
    if amount is null or amount not between 1 and 10000 or audit_reason is null
      or length(audit_reason) not between 3 and 225 or request_id is null then raise exception 'Enter an amount and reason.'; end if;
    perform 1 from arcade_private.v8_wallets w where w.player=player.id for update;
    if not found then raise exception 'This player has not opened an account wallet.'; end if;
    select * into prior from arcade_private.v8_wallet_entries e where e.adjustment=request_id;
    select coalesce(sum(e.change),0) into coins from arcade_private.v8_wallet_entries e where e.player=player.id;
    if prior.id is not null then
      if prior.player<>player.id or prior.change<>-amount then raise exception 'Use a new request for a different adjustment.'; end if;
    else
      if amount>coins then raise exception 'This wallet has fewer coins than the requested amount.'; end if;
      insert into arcade_private.v8_wallet_entries(player,adjustment,change) values(player.id,request_id,-amount);
      insert into public.arcade_admin_log(actor,target,action,reason)
        values(who,player.id,'remove-coins',amount||' coins. '||audit_reason);
      coins:=coins-amount;
    end if;
  elsif action='details' then
    select case when exists(select 1 from arcade_private.v8_wallets w where w.player=player.id)
      then coalesce(sum(e.change),0) end into coins from arcade_private.v8_wallet_entries e where e.player=player.id;
  else
    raise exception 'Unknown owner action.';
  end if;
  return jsonb_build_object('username',player.username,'code',player.code,'coins',coins,'admin',player.admin,'owner',player.owner,
    'pirate_token',player.pirate_token,'token_blacklisted',player.token_blacklisted,
    'suspended',coalesce(player.banned_until>now(),false),'ban_until',player.banned_until,'ban_reason',player.ban_reason,
    'audit',(select coalesce(jsonb_agg(to_jsonb(log) order by log.id desc),'[]') from (
      select l.id,l.action,l.reason,l.created_at,p.username as actor
      from public.arcade_admin_log l left join public.arcade_profiles p on p.id=l.actor
      where l.target=player.id order by l.id desc limit 30) log)
  );
end;
$$;

revoke all on function public.arcade_v81_owner_players(text,text,uuid,integer,text,uuid) from public,anon,authenticated;
grant execute on function public.arcade_v81_owner_players(text,text,uuid,integer,text,uuid) to authenticated;
commit;
