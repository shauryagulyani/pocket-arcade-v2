begin;

create table if not exists arcade_private.v8_seasons (
  id text primary key check (id ~ '^[a-z0-9-]{1,40}$'),
  name text not null check (length(name) between 1 and 80),
  starts_at timestamptz not null,
  ends_at timestamptz check (ends_at>starts_at)
);
create table if not exists arcade_private.v8_season_rewards (
  season text references arcade_private.v8_seasons(id),
  tier smallint check (tier between 1 and 50),
  xp integer not null check (xp>0),
  coins integer,
  item text,
  primary key (season,tier),
  unique (season,xp),
  check ((coins between 1 and 50 and item is null and coins is not null)
    or (item is not null and coins is null))
);
create table if not exists arcade_private.v8_season_claims (
  player uuid references public.arcade_profiles(id) on delete cascade,
  season text,
  tier smallint,
  claimed_at timestamptz not null default clock_timestamp(),
  primary key (player,season,tier),
  foreign key (season,tier) references arcade_private.v8_season_rewards(season,tier)
);
alter table arcade_private.v8_seasons enable row level security;
alter table arcade_private.v8_season_rewards enable row level security;
alter table arcade_private.v8_season_claims enable row level security;
revoke all on arcade_private.v8_seasons,arcade_private.v8_season_rewards,arcade_private.v8_season_claims
  from public,anon,authenticated;

insert into arcade_private.v8_seasons (id,name,starts_at) values ('origins','Arcade Origins',clock_timestamp())
  on conflict do nothing;
insert into arcade_private.v8_season_rewards (season,tier,xp,coins,item) values
  ('origins',1,25,25,null),('origins',2,50,null,'ice'),('origins',3,100,null,'mono'),
  ('origins',4,150,30,null),('origins',5,225,null,'forest'),('origins',6,300,null,'rider'),
  ('origins',7,400,50,null),('origins',8,525,null,'violet'),('origins',9,650,null,'sunset'),
  ('origins',10,800,null,'champion') on conflict do nothing;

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
      elsif not exists (select 1 from public.arcade_gifts where recipient_id=who and kind='item' and item=reward.item)
        and not exists (select 1 from arcade_private.v8_wallet_entries where player=who and item=reward.item)
      then
        insert into public.arcade_gifts (recipient_id,sender_id,kind,item) values (who,who,'item',reward.item);
      end if;
    end if;
  end if;
  return jsonb_build_object('id',track.id,'name',track.name,'xp',progress,'wallet',has_wallet,
    'rewards',(select jsonb_agg(jsonb_build_object('tier',r.tier,'xp',r.xp,'coins',r.coins,'item',r.item,
        'claimed',c.tier is not null) order by r.tier)
      from arcade_private.v8_season_rewards r left join arcade_private.v8_season_claims c
        on c.player=who and c.season=r.season and c.tier=r.tier where r.season=track.id),
    'history',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name) order by s.starts_at desc),'[]')
      from arcade_private.v8_seasons s where s.ends_at<=now())
  );
end;
$$;

revoke all on function public.arcade_v8_season(text,text,integer) from public,anon,authenticated;
grant execute on function public.arcade_v8_season(text,text,integer) to authenticated;

commit;
