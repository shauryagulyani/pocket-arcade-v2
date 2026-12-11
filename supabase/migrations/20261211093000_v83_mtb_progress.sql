begin;

-- Live race mastery and challenges use only service-verified finishes.
create function public.arcade_v83_mtb_progress(action text default 'get', challenge text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  who uuid := auth.uid();
  today date := (now() at time zone 'UTC')::date;
  week_start date := date_trunc('week',today::timestamp)::date;
  today_start timestamptz := today::timestamp at time zone 'UTC';
  week_boundary timestamptz := week_start::timestamp at time zone 'UTC';
  daily_key text := 'mtb-live-daily:'||to_char(today,'YYYY-MM-DD');
  weekly_key text := 'mtb-live-weekly:'||to_char(week_start,'YYYY-MM-DD');
  daily_count bigint;
  weekly_count bigint;
  rides bigint;
  mastery_xp bigint;
  claimed_now boolean := false;
begin
  perform arcade_private.require_username();
  if action is null or action not in ('get','claim') or
    (action='claim' and (challenge is null or challenge not in ('daily','weekly'))) then
    raise exception 'Choose an MTB challenge.';
  end if;
  select count(*),count(distinct (r.finished_at at time zone 'UTC')::date)*25,
    count(*) filter(where r.finished_at>=today_start),
    count(distinct r.track) filter(where r.finished_at>=week_boundary)
  into rides,mastery_xp,daily_count,weekly_count from arcade_private.v83_mtb_results r
  where r.player=who and r.score is not null;
  if action='claim' then
    if challenge='daily' and daily_count<1 or challenge='weekly' and weekly_count<3 then
      raise exception 'Finish this challenge before claiming it.';
    end if;
    insert into arcade_private.v7_rewards(player,reward,xp) values (
      who,case when challenge='daily' then daily_key else weekly_key end,case when challenge='daily' then 25 else 90 end
    ) on conflict do nothing;
    claimed_now:=found;
  end if;
  return jsonb_build_object('played',rides,'xp',mastery_xp,'claimedNow',claimed_now,'challenges',jsonb_build_array(
    jsonb_build_object('id','daily','progress',least(daily_count,1),'target',1,'xp',25,
      'claimed',exists(select 1 from arcade_private.v7_rewards r where r.player=who and r.reward=daily_key)),
    jsonb_build_object('id','weekly','progress',least(weekly_count,3),'target',3,'xp',90,
      'claimed',exists(select 1 from arcade_private.v7_rewards r where r.player=who and r.reward=weekly_key))
  ));
end;
$$;
revoke all on function public.arcade_v83_mtb_progress(text,text) from public,anon,authenticated;
grant execute on function public.arcade_v83_mtb_progress(text,text) to authenticated;

commit;
