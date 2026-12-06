begin;

create table if not exists arcade_private.v8_season_cosmetics (
  id text primary key check (id ~ '^[a-z0-9-]{1,48}$'),
  kind text not null check (kind in ('banner','frame','title','theme','badge')),
  name text not null check (length(name) between 1 and 64),
  accent text not null check (accent ~ '^#[0-9a-fA-F]{6}$')
);
create table if not exists arcade_private.v8_season_equipped (
  player uuid references public.arcade_profiles(id) on delete cascade,
  kind text check (kind in ('banner','frame','title','theme','badge')),
  cosmetic text not null references arcade_private.v8_season_cosmetics(id),
  primary key (player,kind)
);
create index if not exists v8_season_equipped_cosmetic on arcade_private.v8_season_equipped(cosmetic);
alter table arcade_private.v8_season_cosmetics enable row level security;
alter table arcade_private.v8_season_equipped enable row level security;
revoke all on arcade_private.v8_season_cosmetics,arcade_private.v8_season_equipped from public,anon,authenticated;

alter table arcade_private.v8_season_rewards
  add column if not exists cosmetic text references arcade_private.v8_season_cosmetics(id);
alter table arcade_private.v8_season_rewards drop constraint if exists v8_season_rewards_check;
alter table arcade_private.v8_season_rewards drop constraint if exists v8_season_reward_contents;
alter table arcade_private.v8_season_rewards add constraint v8_season_reward_contents check (
  num_nonnulls(coins,item,cosmetic)=1 and (coins is null or coins between 1 and 50)
);
create index if not exists v8_season_rewards_cosmetic on arcade_private.v8_season_rewards(cosmetic) where cosmetic is not null;

insert into arcade_private.v8_season_cosmetics (id,kind,name,accent) values
  ('origins-circuit-frame','frame','Circuit Frame','#6ad9d0'),
  ('origins-new-circuit','badge','New Circuit','#9deac6'),
  ('origins-first-light','banner','First Light','#5e70cb'),
  ('origins-checkpoint-crew','badge','Checkpoint Crew','#f4bd72'),
  ('origins-circuit-scout','title','Circuit Scout','#91d4f4'),
  ('origins-free-play','badge','Free Play','#d9adf5'),
  ('origins-signal-boost','badge','Signal Boost','#b2e19a'),
  ('origins-midnight-arcade','theme','Midnight Arcade','#ad8dff'),
  ('origins-sunset-frame','frame','Sunset Frame','#f0a578'),
  ('origins-perfect-pixel','badge','Perfect Pixel','#80c7f5'),
  ('origins-copper-sky','banner','Copper Sky','#ba766f'),
  ('origins-round-runner','badge','Round Runner','#a2d8c7'),
  ('origins-high-score-chaser','title','High Score Chaser','#f6c786'),
  ('origins-cosmic-cabinet','badge','Cosmic Cabinet','#a8a1f8'),
  ('origins-sea-glass-arcade','theme','Sea Glass Arcade','#78e8d5'),
  ('origins-game-library','badge','Game Library','#c395e9'),
  ('origins-afterglow-frame','frame','Afterglow Frame','#e6abb7'),
  ('origins-ghost-circuit','badge','Ghost Circuit','#6ec3d6'),
  ('origins-forest-signal','banner','Forest Signal','#218577'),
  ('origins-season-sprint','badge','Season Sprint','#f5ba5b'),
  ('origins-arcade-pathfinder','title','Arcade Pathfinder','#86dfba'),
  ('origins-orbit-loop','badge','Orbit Loop','#b9affc'),
  ('origins-copper-glow-arcade','theme','Copper Glow Arcade','#efb277'),
  ('origins-arcade-artisan','badge','Arcade Artisan','#94cddd'),
  ('origins-origins-frame','frame','Origins Frame','#e7da84'),
  ('origins-home-stretch','badge','Home Stretch','#f1a886'),
  ('origins-final-horizon','banner','Final Horizon','#6456ab'),
  ('origins-nova-cabinet','badge','Nova Cabinet','#91c7f3'),
  ('origins-origins-champion','title','Origins Champion','#e9d189'),
  ('origins-all-circuits-clear','badge','All Circuits Clear','#a5dba4'),
  ('origins-player-select','badge','Player Select','#f1b5e6'),
  ('origins-one-more-round','badge','One More Round','#6dd9dd'),
  ('origins-archive-keeper','badge','Archive Keeper','#f6c575'),
  ('origins-origins-deluxe','theme','Origins Deluxe','#f9da89') on conflict do nothing;

insert into arcade_private.v8_season_rewards (season,tier,xp,coins,cosmetic) values
  ('origins',11,850,null,'origins-circuit-frame'),
  ('origins',12,900,null,'origins-new-circuit'),
  ('origins',13,950,null,'origins-first-light'),
  ('origins',14,1000,25,null),
  ('origins',15,1050,null,'origins-checkpoint-crew'),
  ('origins',16,1100,null,'origins-circuit-scout'),
  ('origins',17,1150,null,'origins-free-play'),
  ('origins',18,1200,null,'origins-signal-boost'),
  ('origins',19,1250,null,'origins-midnight-arcade'),
  ('origins',20,1300,30,null),
  ('origins',21,1350,null,'origins-sunset-frame'),
  ('origins',22,1400,null,'origins-perfect-pixel'),
  ('origins',23,1450,null,'origins-copper-sky'),
  ('origins',24,1500,null,'origins-round-runner'),
  ('origins',25,1550,null,'origins-high-score-chaser'),
  ('origins',26,1600,null,'origins-cosmic-cabinet'),
  ('origins',27,1650,35,null),
  ('origins',28,1700,null,'origins-sea-glass-arcade'),
  ('origins',29,1750,null,'origins-game-library'),
  ('origins',30,1800,null,'origins-afterglow-frame'),
  ('origins',31,1850,null,'origins-ghost-circuit'),
  ('origins',32,1900,null,'origins-forest-signal'),
  ('origins',33,1950,null,'origins-season-sprint'),
  ('origins',34,2000,40,null),
  ('origins',35,2050,null,'origins-arcade-pathfinder'),
  ('origins',36,2100,null,'origins-orbit-loop'),
  ('origins',37,2150,null,'origins-copper-glow-arcade'),
  ('origins',38,2200,null,'origins-arcade-artisan'),
  ('origins',39,2250,null,'origins-origins-frame'),
  ('origins',40,2300,null,'origins-home-stretch'),
  ('origins',41,2350,null,'origins-final-horizon'),
  ('origins',42,2400,45,null),
  ('origins',43,2450,null,'origins-nova-cabinet'),
  ('origins',44,2500,null,'origins-origins-champion'),
  ('origins',45,2550,null,'origins-all-circuits-clear'),
  ('origins',46,2600,null,'origins-player-select'),
  ('origins',47,2650,null,'origins-one-more-round'),
  ('origins',48,2700,null,'origins-archive-keeper'),
  ('origins',49,2750,50,null),
  ('origins',50,2800,null,'origins-origins-deluxe') on conflict do nothing;

create or replace function public.arcade_v8_season(
  action text default 'get', season_id text default 'origins', tier integer default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  track arcade_private.v8_seasons;
  reward arcade_private.v8_season_rewards;
  progress bigint;
  has_wallet boolean;
begin
  perform arcade_private.require_username();
  if action is null or action not in ('get','claim') then raise exception 'Unknown season action.'; end if;
  select * into track from arcade_private.v8_seasons s where s.id=season_id and s.starts_at<=now();
  if not found then raise exception 'Season unavailable.'; end if;
  select coalesce(sum(r.xp),0) into progress from arcade_private.v7_rewards r
    where r.player=who and r.awarded_at>=track.starts_at
      and (track.ends_at is null or r.awarded_at<track.ends_at)
      and (r.reward like 'daily:%' or r.reward like 'achievement:%');
  select exists (select 1 from arcade_private.v8_wallets where player=who) into has_wallet;

  if action='claim' then
    select * into reward from arcade_private.v8_season_rewards r where r.season=season_id and r.tier=$3;
    if not found or progress<reward.xp then raise exception 'This reward is still locked.'; end if;
    if reward.coins is not null and not has_wallet then raise exception 'Open your account wallet in the shop to claim coins.'; end if;
    insert into arcade_private.v8_season_claims (player,season,tier)
      values (who,season_id,reward.tier) on conflict do nothing;
    if found then
      if reward.coins is not null then
        insert into public.arcade_gifts (recipient_id,sender_id,kind,amount) values (who,who,'coins',reward.coins);
      elsif reward.item is not null and not exists (select 1 from public.arcade_gifts where recipient_id=who and kind='item' and item=reward.item)
        and not exists (select 1 from arcade_private.v8_wallet_entries where player=who and item=reward.item)
      then
        insert into public.arcade_gifts (recipient_id,sender_id,kind,item) values (who,who,'item',reward.item);
      end if;
    end if;
  end if;
  return jsonb_build_object('id',track.id,'name',track.name,'xp',progress,'wallet',has_wallet,
    'rewards',(select jsonb_agg(jsonb_build_object('tier',r.tier,'xp',r.xp,'coins',r.coins,'item',r.item,
        'appearance',case when x.id is not null then jsonb_build_object('id',x.id,'kind',x.kind,'name',x.name,'accent',x.accent) end,
        'claimed',c.tier is not null) order by r.tier)
      from arcade_private.v8_season_rewards r left join arcade_private.v8_season_claims c
        on c.player=who and c.season=r.season and c.tier=r.tier
      left join arcade_private.v8_season_cosmetics x on x.id=r.cosmetic where r.season=track.id),
    'history',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name) order by s.starts_at desc),'[]')
      from arcade_private.v8_seasons s where s.ends_at<=now())
  );
end;
$$;

create or replace function public.arcade_v8_season_style(
  action text default 'get', cosmetic_id text default null, slot text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  selected arcade_private.v8_season_cosmetics;
begin
  perform arcade_private.require_username();
  if action='equip' then
    select * into selected from arcade_private.v8_season_cosmetics x where x.id=$2 and exists (
      select 1 from arcade_private.v8_season_claims c
      join arcade_private.v8_season_rewards r on r.season=c.season and r.tier=c.tier
      where c.player=who and r.cosmetic=x.id
    );
    if not found then raise exception 'Claim this cosmetic before equipping it.'; end if;
    insert into arcade_private.v8_season_equipped(player,kind,cosmetic) values (who,selected.kind,selected.id)
      on conflict (player,kind) do update set cosmetic=excluded.cosmetic;
  elsif action='clear' then
    if slot is null or slot not in ('banner','frame','title','theme','badge') then raise exception 'Choose a cosmetic slot.'; end if;
    delete from arcade_private.v8_season_equipped e where e.player=who and e.kind=slot;
  elsif action is distinct from 'get' then raise exception 'Unknown season style action.'; end if;

  return jsonb_build_object(
    'owned',(select coalesce(jsonb_agg(to_jsonb(x) order by x.kind,x.name),'[]')
      from arcade_private.v8_season_cosmetics x where exists (
        select 1 from arcade_private.v8_season_claims c
        join arcade_private.v8_season_rewards r on r.season=c.season and r.tier=c.tier
        where c.player=who and r.cosmetic=x.id
      )),
    'equipped',(select coalesce(jsonb_object_agg(e.kind,to_jsonb(x)),'{}')
      from arcade_private.v8_season_equipped e join arcade_private.v8_season_cosmetics x on x.id=e.cosmetic
      where e.player=who)
  );
end;
$$;

revoke all on function public.arcade_v8_season(text,text,integer),public.arcade_v8_season_style(text,text,text)
  from public,anon,authenticated;
grant execute on function public.arcade_v8_season(text,text,integer),public.arcade_v8_season_style(text,text,text)
  to authenticated;
commit;
