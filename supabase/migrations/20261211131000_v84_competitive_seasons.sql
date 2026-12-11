begin;
alter table arcade_private.v8_season_cosmetics drop constraint v8_season_cosmetics_kind_check;
alter table arcade_private.v8_season_cosmetics add check (kind in ('banner','frame','title','theme','badge','icon','bike','vehicle'));
alter table arcade_private.v8_season_equipped drop constraint v8_season_equipped_kind_check;
alter table arcade_private.v8_season_equipped add check (kind in ('banner','frame','title','theme','badge','icon','bike','vehicle'));

create table arcade_private.v84_season_rewards (
  season text references arcade_private.v84_seasons(id),
  tier integer check(tier between 1 and 50),
  xp integer not null check (xp>0),
  coins integer check (coins between 1 and 50),
  cosmetic text unique references arcade_private.v8_season_cosmetics(id),
  primary key (season,tier),
  check (num_nonnulls(coins,cosmetic)=1)
);
create table arcade_private.v84_season_claims (
  player uuid references public.arcade_profiles(id) on delete cascade,
  season text,
  tier integer,
  claimed_at timestamptz not null default clock_timestamp(),
  primary key(player,season,tier),
  foreign key(season,tier) references arcade_private.v84_season_rewards(season,tier)
);
create table arcade_private.v84_season_challenges (
  player uuid references public.arcade_profiles(id) on delete cascade,
  season text references arcade_private.v84_seasons(id),
  challenge text check(challenge in ('daily','weekly','season')),
  period date,
  xp integer not null check(xp in (40,120,250)),
  primary key(player,season,challenge,period)
);
create table arcade_private.v84_competitive_audit (
  id uuid primary key default gen_random_uuid(),
  actor uuid references public.arcade_profiles(id) on delete set null,
  target text not null,
  action text not null,
  detail text not null default '',
  created_at timestamptz not null default clock_timestamp()
);
create index v84_competitive_audit_pages on arcade_private.v84_competitive_audit(created_at desc,id);
alter table arcade_private.v84_season_rewards enable row level security;
alter table arcade_private.v84_season_claims enable row level security;
alter table arcade_private.v84_season_challenges enable row level security;
alter table arcade_private.v84_competitive_audit enable row level security;
revoke all on arcade_private.v84_season_rewards,arcade_private.v84_season_claims,arcade_private.v84_season_challenges,
  arcade_private.v84_competitive_audit from public,anon,authenticated;

create function arcade_private.v84_seed_season(s arcade_private.v84_seasons)
returns void language plpgsql set search_path='' as $$
declare
  kinds text[] := array['badge','icon','title','frame','banner','bike','vehicle','theme'];
  colors text[] := array['#4bb8aa','#d6a764','#7fa7e8','#c494d3','#91c56b','#ee897c'];
begin
  insert into arcade_private.v8_season_cosmetics(id,kind,name,accent)
    select s.id||'-'||level,kinds[1+((level-level/3-1)%8)],left(s.name,35)||' · '||
      case kinds[1+((level-level/3-1)%8)] when 'bike' then 'Bike Kit'
        when 'vehicle' then 'Vehicle Livery' else initcap(kinds[1+((level-level/3-1)%8)]) end||' '||level,
      colors[1+((level-1)%6)]
    from generate_series(1,50) level where level%3<>0;
  insert into arcade_private.v84_season_rewards(season,tier,xp,coins,cosmetic)
    select s.id,level,case when level=1 then 25 else level*50 end,
      case when level%3=0 then 20+floor(level/5)::integer*2 end,
      case when level%3<>0 then s.id||'-'||level end from generate_series(1,50) level;
end;
$$;
select arcade_private.v84_seed_season(s) from arcade_private.v84_seasons s;

create function arcade_private.v84_season_play(who uuid, s arcade_private.v84_seasons)
returns table(played_at timestamptz, track text) language sql stable set search_path='' as $$
  select r.start_at,r.track from arcade_private.v83_mtb_results r
    where r.player=who and r.score is not null and r.start_at>=s.starts_at and r.start_at<s.ends_at
  union all
  select r.finished_at,null::text from arcade_private.v8_turn_results r
    where (r.host=who or r.guest=who) and r.game in ('shootout','moto')
      and r.finished_at>=s.starts_at and r.finished_at<s.ends_at
$$;

create function public.arcade_v84_season(
  action text default 'get', season_ref text default null, tier_ref integer default null, challenge_ref text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  who uuid := auth.uid();
  season arcade_private.v84_seasons;
  reward arcade_private.v84_season_rewards;
  stamp timestamptz := clock_timestamp();
  day_key date := (stamp at time zone 'UTC')::date;
  week_key date := date_trunc('week',stamp at time zone 'UTC')::date;
  season_key date;
  daily integer;
  weekly integer;
  season_trails integer;
  play_xp integer;
  total integer;
  claimed boolean := false;
  wallet boolean;
  next_key date;
  next_xp integer;
  challenge_rows jsonb;
begin
  perform arcade_private.require_username();
  if action is null or action not in ('get','claim','challenge') then raise exception 'Choose a season action.'; end if;
  select s.* into season from arcade_private.v84_seasons s
    where s.starts_at<=stamp and (season_ref is null or s.id=season_ref) order by s.starts_at desc limit 1;
  if season.id is null then raise exception 'Choose an available competitive season.'; end if;
  season_key:=(season.starts_at at time zone 'UTC')::date;

  with play as materialized (select * from arcade_private.v84_season_play(who,season)),
  days as (select (played_at at time zone 'UTC')::date as day,count(*) as count from play group by 1)
  select (select coalesce(sum(least(count,3)*25),0) from days),
    count(*) filter(where (played_at at time zone 'UTC')::date=day_key),
    count(distinct track) filter(where (played_at at time zone 'UTC')::date>=week_key),
    count(distinct track) into play_xp,daily,weekly,season_trails from play;

  if action='challenge' then
    if stamp>=season.ends_at then raise exception 'This challenge has ended.'; end if;
    case challenge_ref
      when 'daily' then
        if daily<2 then raise exception 'Finish two eligible games today.'; end if;
        next_key:=day_key;next_xp:=40;
      when 'weekly' then
        if weekly<3 then raise exception 'Finish on three different MTB trails this week.'; end if;
        next_key:=week_key;next_xp:=120;
      when 'season' then
        if season_trails<6 then raise exception 'Finish on all six MTB trails this season.'; end if;
        next_key:=season_key;next_xp:=250;
      else raise exception 'Choose a season challenge.';
    end case;
    insert into arcade_private.v84_season_challenges(player,season,challenge,period,xp)
      values(who,season.id,challenge_ref,next_key,next_xp) on conflict do nothing;
    claimed:=found;
    if claimed then
      insert into arcade_private.v7_rewards(player,reward,xp)
        values(who,'v84:'||season.id||':'||challenge_ref||':'||next_key::text,next_xp) on conflict do nothing;
    end if;
  end if;

  select play_xp+coalesce(sum(c.xp),0) into total from arcade_private.v84_season_challenges c where c.player=who and c.season=season.id;
  select exists(select 1 from arcade_private.v8_wallets w where w.player=who) into wallet;
  if action='claim' then
    select * into reward from arcade_private.v84_season_rewards r where r.season=season.id and r.tier=tier_ref;
    if reward.tier is null or total<reward.xp then raise exception 'This reward is still locked.'; end if;
    if reward.coins is not null and not wallet then raise exception 'Open your account wallet first.'; end if;
    insert into arcade_private.v84_season_claims(player,season,tier) values(who,season.id,reward.tier)
      on conflict do nothing;
    claimed:=found;
    if claimed and reward.coins is not null then
      insert into public.arcade_gifts(recipient_id,sender_id,kind,amount) values(who,who,'coins',reward.coins);
    end if;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'progress',least(v.progress,v.target),'target',v.target,
    'xp',v.xp,'claimed',c.player is not null) order by v.position),'[]') into challenge_rows
    from (values (1,'daily',daily,2,40,day_key),(2,'weekly',weekly,3,120,week_key),
      (3,'season',season_trails,6,250,season_key)) v(position,id,progress,target,xp,period)
    left join arcade_private.v84_season_challenges c on c.player=who and c.season=season.id
      and c.challenge=v.id and c.period=v.period where stamp<season.ends_at;

  return jsonb_build_object('id',season.id,'name',season.name,'starts',season.starts_at,'ends',season.ends_at,
    'server',stamp,'active',stamp<season.ends_at,'xp',total,'wallet',wallet,'claimedNow',claimed,'challenges',challenge_rows,
    'history',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name) order by s.starts_at desc),'[]')
      from arcade_private.v84_seasons s where s.starts_at<=stamp),
    'rewards',(select jsonb_agg(jsonb_build_object('tier',r.tier,'xp',r.xp,'coins',r.coins,'appearance',to_jsonb(c),
      'claimed',a.player is not null) order by r.tier)
      from arcade_private.v84_season_rewards r left join arcade_private.v8_season_cosmetics c on c.id=r.cosmetic
      left join arcade_private.v84_season_claims a on a.player=who and a.season=r.season and a.tier=r.tier where r.season=season.id));
end;
$$;

create or replace function arcade_private.v83_appearance_owned(who uuid, item text)
returns boolean language sql stable set search_path='' as $$
  select exists (
    select 1 from arcade_private.v8_season_claims c
    join arcade_private.v8_season_rewards r on r.season=c.season and r.tier=c.tier
    where c.player=$1 and r.cosmetic=$2
  ) or (
    $2 in ('mtb-trail-circuit-badge','mtb-trail-guide-title','mtb-switchback-frame')
    and exists(select 1 from arcade_private.v7_rewards r where r.player=$1 and r.reward like 'mtb-live-weekly:%')
  ) or exists (
    select 1 from arcade_private.v84_season_claims a join arcade_private.v84_season_rewards r using(season,tier)
    where a.player=$1 and r.cosmetic=$2
  )
$$;

create function public.arcade_v84_season_manage(
  action text default 'list', season_ref text default null, label text default null,
  opens timestamptz default null, closes timestamptz default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  who uuid := arcade_private.v81_require_owner();
  created arcade_private.v84_seasons;
begin
  if action='schedule' then
    if season_ref is null or season_ref='origins' or season_ref!~'^[a-z0-9-]{3,24}$'
      or label is null or length(btrim(label)) not between 3 and 48
      or opens is null or closes is null or opens<=clock_timestamp() or closes<=opens or closes>opens+interval '180 days' then
      raise exception 'Choose a valid future season window.';
    end if;
    insert into arcade_private.v84_seasons(id,name,starts_at,ends_at) values(season_ref,btrim(label),opens,closes)
      returning * into created;
    perform arcade_private.v84_seed_season(created);
    insert into arcade_private.v84_competitive_audit(actor,target,action,detail)
      values(who,created.name,'season-scheduled',created.id);
  elsif action is distinct from 'list' then raise exception 'Unknown season management action.'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(s) order by s.starts_at desc),'[]') from arcade_private.v84_seasons s);
end;
$$;

create function public.arcade_v84_audit(
  filter text default 'all', search_term text default null, before_time timestamptz default null, before_key text default null
) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform arcade_private.v81_require_owner();
  if filter is null or filter not in ('all','moderation','gifts','reports','announcements','competition')
    or (before_time is null)<>(before_key is null) or length(before_key)>90 or length(search_term)>80 then
    raise exception 'Invalid audit filter.';
  end if;
  return (select coalesce(jsonb_agg(to_jsonb(page) order by page.created_at desc,page.key desc),'[]') from (
    select f.* from (
      select * from arcade_private.v81_audit_feed
      union all
      select 'competition','v84:'||l.id,l.created_at,l.action,arcade_private.player_name(l.actor),l.target,l.detail
      from arcade_private.v84_competitive_audit l
    ) f where (filter='all' or f.section=filter)
      and (nullif(btrim(search_term),'') is null or strpos(lower(concat_ws(' ',f.action,f.actor,f.target,f.detail)),lower(btrim(search_term)))>0)
      and (before_time is null or (f.created_at,f.key)<(before_time,before_key))
    order by f.created_at desc,f.key desc limit 25
  ) page);
end;
$$;

revoke all on function arcade_private.v84_seed_season(arcade_private.v84_seasons),
  arcade_private.v84_season_play(uuid,arcade_private.v84_seasons),public.arcade_v84_season(text,text,integer,text),
  public.arcade_v84_season_manage(text,text,text,timestamptz,timestamptz), public.arcade_v84_audit(text,text,timestamptz,text)
  from public,anon,authenticated;
grant execute on function public.arcade_v84_season(text,text,integer,text),public.arcade_v84_season_manage(text,text,text,timestamptz,timestamptz),
  public.arcade_v84_audit(text,text,timestamptz,text) to authenticated;

create or replace function public.arcade_v8_season_style(
  action text default 'get', cosmetic_id text default null, slot text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  who uuid := auth.uid();
  selected arcade_private.v8_season_cosmetics;
begin
  perform arcade_private.require_username();
  if action='equip' then
    select * into selected from arcade_private.v8_season_cosmetics x
      where x.id=$2 and arcade_private.v83_appearance_owned(who,x.id);
    if not found then raise exception 'Claim this cosmetic before equipping it.'; end if;
    insert into arcade_private.v8_season_equipped(player,kind,cosmetic) values (who,selected.kind,selected.id)
      on conflict (player,kind) do update set cosmetic=excluded.cosmetic;
  elsif action='clear' then
    if slot is null or slot not in ('banner','frame','title','theme','badge','icon','bike','vehicle') then raise exception 'Choose a cosmetic slot.'; end if;
    delete from arcade_private.v8_season_equipped e where e.player=who and e.kind=slot;
  elsif action is distinct from 'get' then raise exception 'Unknown season style action.'; end if;

  return jsonb_build_object(
    'owned',(select coalesce(jsonb_agg(to_jsonb(x) order by x.kind,x.name),'[]')
      from arcade_private.v8_season_cosmetics x where arcade_private.v83_appearance_owned(who,x.id)),
    'equipped',(select coalesce(jsonb_object_agg(e.kind,to_jsonb(x)),'{}')
      from arcade_private.v8_season_equipped e join arcade_private.v8_season_cosmetics x on x.id=e.cosmetic
      where e.player=who)
  );
end;
$$;

commit;
