begin;

create table arcade_private.v84_career_settings (
  player uuid primary key references public.arcade_profiles(id) on delete cascade,
  visibility text not null check(visibility in ('private','friends','public'))
);
create table arcade_private.v84_mtb_replays (
  ticket uuid primary key references arcade_private.v83_mtb_results(ticket) on delete cascade,
  recording jsonb not null check(octet_length(recording::text)<=115000)
);
alter table arcade_private.v84_career_settings enable row level security;
alter table arcade_private.v84_mtb_replays enable row level security;
revoke all on arcade_private.v84_career_settings,arcade_private.v84_mtb_replays from public,anon,authenticated;

create function public.arcade_v84_mtb_finish(
  rider uuid,ticket uuid,verification uuid,elapsed_ms integer,duration_ms integer,replay jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  old_score integer;
  output jsonb;
begin
  if jsonb_typeof(replay) is distinct from 'object' or replay->>'version' is distinct from '2'
    or jsonb_typeof(replay->'frames') is distinct from 'array' or octet_length(replay::text)>115000 then
    raise exception 'Invalid verified replay.';
  end if;
  select f.score into old_score from arcade_private.v83_mtb_results f where f.ticket=$2 and f.player=$1 for update;
  if not found then raise exception 'Live race ticket unavailable.'; end if;
  output:=public.arcade_v83_mtb_verify('finish',rider,ticket,verification,elapsed_ms,duration_ms);
  if old_score is null then insert into arcade_private.v84_mtb_replays values(ticket,replay) on conflict do nothing; end if;
  return output;
end;
$$;
revoke all on function public.arcade_v84_mtb_finish(uuid,uuid,uuid,integer,integer,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.arcade_v84_mtb_finish(uuid,uuid,uuid,integer,integer,jsonb) to service_role;

create function public.arcade_v84_career(
  action text default 'get', player_name text default null, visibility text default null, reference uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  who uuid := auth.uid();
  target uuid := who;
  setting text;
  username text;
  found_replay jsonb;
begin
  perform arcade_private.require_username();
  if action='visibility' then
    if visibility is null or visibility not in ('private','friends','public') then raise exception 'Choose a career visibility.'; end if;
    insert into arcade_private.v84_career_settings(player,visibility) values(who,$3)
      on conflict(player) do update set visibility=excluded.visibility;
  elsif action='replay' then
    select jsonb_build_object('track',r.track,'bike',r.bike,'score',r.score,'recording',p.recording)
      into found_replay from arcade_private.v84_mtb_replays p join arcade_private.v83_mtb_results r on r.ticket=p.ticket
      where r.player=who and r.ticket=reference;
    if found_replay is null then
      select jsonb_build_object('track',r.track,'bike',r.bike,'score',r.score,'recording',r.ghost)
        into found_replay from arcade_private.v82_mtb_runs r where r.player=who and r.id=reference and r.ghost is not null;
    end if;
    if found_replay is null then raise exception 'Replay unavailable.'; end if;
    return found_replay;
  elsif action='find' then
    if player_name is null or length(btrim(player_name)) not between 3 and 32 then raise exception 'Enter a player name.'; end if;
    if not arcade_private.v82_take_budget(who,'v84-career-find',30,interval '5 minutes') then raise exception 'Try again in a few minutes.'; end if;
    select p.id into target from public.arcade_profiles p where lower(p.username collate "C")=lower(btrim(player_name) collate "C")
      and coalesce(p.banned_until<=now(),true);
  elsif action is distinct from 'get' then raise exception 'Unknown career action.'; end if;
  select coalesce(c.visibility,'private'),p.username into setting,username from public.arcade_profiles p
    left join arcade_private.v84_career_settings c on c.player=p.id where p.id=target;
  if target is null or (target<>who and (setting='private' or arcade_private.v7_blocked(who,target)
    or setting='friends' and not arcade_private.are_friends(who,target))) then
    return jsonb_build_object('error','Career unavailable.');
  end if;
  if target=who then perform arcade_private.v84_settle_player_mtb(who); end if;
  return jsonb_build_object(
    'name',username,'own',target=who,'visibility',case when target=who then setting end,
    'finishes',(select count(*) from arcade_private.v83_mtb_results r where r.player=target and r.score is not null),
    'mastery',(select count(distinct (r.finished_at at time zone 'UTC')::date)*25
      from arcade_private.v83_mtb_results r where r.player=target and r.score is not null),
    'achievements',(select coalesce(jsonb_agg(substr(r.reward,13) order by r.awarded_at),'[]')
      from arcade_private.v7_rewards r where r.player=target and r.reward like 'achievement:%'),
    'seasons',(select coalesce(jsonb_agg(jsonb_build_object('name',s.name,'rating',a.rating,'matches',a.matches,
      'wins',a.wins,'division',arcade_private.v84_division(a.rating,a.matches)) order by s.starts_at desc),'[]')
      from arcade_private.v84_ratings a join arcade_private.v84_seasons s on s.id=a.season
      where a.game='mtb-downhill' and a.player=target),
    'trophies',(select coalesce(jsonb_agg(to_jsonb(x) order by x.earned desc),'[]') from (
      select t.title,t.track,t.score,t.earned_at as earned from arcade_private.v84_trophies t
      where t.player=target order by t.earned_at desc limit 25
    ) x),
    'records',(select coalesce(jsonb_agg(to_jsonb(x) order by x.track),'[]') from (
      select r.track,min(r.score) as live_time from arcade_private.v83_mtb_results r
      where r.player=target and r.score is not null group by r.track
    ) x),
    'history',case when target=who then (public.arcade_v84_ranked_mtb()->'history') else '[]'::jsonb end,
    'replays',case when target=who then (select coalesce(jsonb_agg(to_jsonb(v) order by v.finished desc),'[]') from (
      select * from (
        select r.ticket as id,r.track,r.bike,r.score,r.finished_at as finished,'Live' as category
        from arcade_private.v83_mtb_results r join arcade_private.v84_mtb_replays p on p.ticket=r.ticket where r.player=who
        union all
        select r.id,r.track,r.bike,r.score,r.finished_at,'Time trial'
        from arcade_private.v82_mtb_runs r where r.player=who and r.ghost is not null
      ) sources order by finished desc limit 25
    ) v) else '[]'::jsonb end);
end;
$$;
revoke all on function public.arcade_v84_career(text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.arcade_v84_career(text,text,text,uuid) to authenticated;

commit;
