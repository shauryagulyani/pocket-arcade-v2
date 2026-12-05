begin;

create table if not exists arcade_private.v7_rewards (
  player uuid references public.arcade_profiles(id) on delete cascade,
  reward text not null,
  awarded_at timestamptz not null default clock_timestamp(),
  xp smallint not null check (xp between 1 and 100),
  primary key (player,reward)
);
create table if not exists arcade_private.v7_profile_style (
  player uuid primary key references public.arcade_profiles(id) on delete cascade,
  banner text not null default 'aurora' check (banner in ('aurora','neon','sunrise','ocean')),
  title text check (title in ('duo','competitor','regular'))
);
alter table arcade_private.v7_rewards enable row level security;
alter table arcade_private.v7_profile_style enable row level security;
revoke all on arcade_private.v7_rewards, arcade_private.v7_profile_style from public, anon, authenticated;

create or replace function public.arcade_v7_progress(
  action text default 'get', banner text default null, title text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  daily text := 'daily:' || (clock_timestamp() at time zone 'UTC')::date;
  new_claim boolean := false;
  xp_total bigint;
  style arcade_private.v7_profile_style;
  gift uuid;
begin
  perform arcade_private.require_username();
  if action='claim' then
    insert into arcade_private.v7_rewards (player,reward,xp) values (who,daily,25) on conflict do nothing;
    new_claim := found;
    if new_claim then
      insert into public.arcade_gifts (recipient_id,sender_id,kind,amount)
        values (who,who,'coins',30) returning id into gift;
    end if;
  elsif action='style' then
    if banner is null or banner not in ('aurora','neon','sunrise','ocean') then raise exception 'Choose a valid banner.'; end if;
    if title is not null and (title not in ('duo','competitor','regular') or not exists (
      select 1 from arcade_private.v7_rewards r where r.player=who and r.reward='achievement:'||$3
    )) then raise exception 'Unlock that profile title first.'; end if;
    insert into arcade_private.v7_profile_style (player,banner,title) values (who,$2,$3)
      on conflict (player) do update set banner=excluded.banner,title=excluded.title;
  elsif action is distinct from 'get' then
    raise exception 'Unknown progression action.';
  end if;

  insert into arcade_private.v7_rewards (player,reward,xp)
  select who, achievement.reward, achievement.xp from (
    values
      ('achievement:duo', 50, exists (select 1 from arcade_private.friendships f
        where f.accepted and who in (f.player_a,f.player_b))),
      ('achievement:competitor', 75, exists (select 1 from arcade_private.rooms r
        where r.started and r.guest is not null and who in (r.host,r.guest))),
      ('achievement:regular', 100, (select count(*)>=7 from arcade_private.v7_rewards r
        where r.player=who and r.reward like 'daily:%'))
  ) achievement(reward,xp,eligible)
  where achievement.eligible
  order by achievement.reward
  on conflict do nothing;

  select coalesce(sum(r.xp),0) into xp_total from arcade_private.v7_rewards r where r.player=who;
  select * into style from arcade_private.v7_profile_style s where s.player=who;
  return jsonb_build_object(
    'xp',xp_total,'level',1+xp_total/100,
    'claimedToday',exists (select 1 from arcade_private.v7_rewards r where r.player=who and r.reward=daily),
    'newClaim',new_claim,'gift',case when gift is not null then jsonb_build_object('id',gift,'kind','coins','amount',30) end,
    'banner',coalesce(style.banner,'aurora'),'title',style.title,
    'achievements',(select coalesce(jsonb_agg(substr(r.reward,13) order by r.awarded_at),'[]'::jsonb)
      from arcade_private.v7_rewards r where r.player=who and r.reward like 'achievement:%')
  );
end;
$$;

-- Keep Stage 8 rows and RPC signatures. Apply plausibility bounds when a new record is written.
create or replace function arcade_private.v7_check_score()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.game='memory' and new.score<8)
    or (new.game='minigolf' and new.score<6)
    or (new.game='parkingmaster' and new.score>36)
    or (new.game='g2048' and new.score%4<>0)
    or (new.game='maze' and new.score<1)
    or (new.game='geoguess' and new.score>10)
    or (new.game='cubejump' and new.score>100)
    or (new.game='mtbrider' and new.score>1000)
    or (new.game='pirate-practice' and new.score>22)
    or (new.game='pirateCollection' and new.score>2)
  then raise exception 'Score is outside this game’s supported range.'; end if;
  return new;
end;
$$;

drop trigger if exists v7_check_rank_score on public.arcade_ranks;
create trigger v7_check_rank_score after insert or update of score on public.arcade_ranks
for each row execute function arcade_private.v7_check_score();

create or replace function public.arcade_v7_rank_list(game_id text, period text, friends_only boolean default false)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  bucket date;
  lower_better boolean := game_id in ('memory','minigolf','maze');
begin
  perform public.arcade_assert_active();
  if period is null or period not in ('weekly','all') then raise exception 'Unknown period.'; end if;
  bucket := case when period='weekly' then date_trunc('week',now() at time zone 'UTC')::date else date '1970-01-01' end;
  return (
    with eligible as (
      select r.player_id,r.score,r.updated_at from public.arcade_ranks r
      join public.arcade_profiles p on p.id=r.player_id
      where r.game=$1 and r.period_start=bucket and coalesce(p.banned_until<=now(),true)
        and (not coalesce(friends_only,false) or r.player_id=who or arcade_private.are_friends(who,r.player_id))
    ), ranked as (
      select e.*, row_number() over (order by case when lower_better then e.score else -e.score end,
        e.updated_at,e.player_id) as position from eligible e
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'username',coalesce(p.username,'Unnamed player'),'icon',p.profile_icon,'title',p.equipped_title,
      'achievementTitle',s.title,'banner',s.banner,'score',q.score,'rank',q.position,'mine',q.player_id=who
    ) order by q.position),'[]'::jsonb)
    from ranked q join public.arcade_profiles p on p.id=q.player_id
    left join arcade_private.v7_profile_style s on s.player=q.player_id
    where q.position<=50 or q.player_id=who
  );
end;
$$;

revoke all on function arcade_private.v7_check_score(), public.arcade_v7_progress(text,text,text),
  public.arcade_v7_rank_list(text,text,boolean) from public, anon, authenticated;
grant execute on function public.arcade_v7_progress(text,text,text), public.arcade_v7_rank_list(text,text,boolean) to authenticated;

commit;
