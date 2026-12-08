begin;

create or replace function public.arcade_v8_weekly_quests(
  action text default 'get', week_start date default null, quest_id text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  current_week date := date_trunc('week',now() at time zone 'UTC')::date;
  selected_week date := coalesce(week_start,current_week);
  start_at timestamptz := selected_week::timestamp at time zone 'UTC';
  end_at timestamptz := start_at+interval '168 hours';
  matches bigint;
  modes bigint;
  opponents bigint;
  golf_days bigint;
  quest record;
  reward_key text;
  result jsonb := '[]'::jsonb;
  claimed_now boolean := false;
begin
  perform arcade_private.require_username();
  if action is null or action not in ('get','claim') then raise exception 'Unknown quest action.'; end if;
  if action='claim' and (quest_id is null or quest_id not in ('first-match','two-modes','two-rivals','golf-days')) then
    raise exception 'Choose a weekly quest.';
  end if;
  if selected_week not in (current_week,current_week-7) then raise exception 'This quest week is closed.'; end if;

  select count(*),count(distinct game),count(distinct opponent),count(*) filter(where game='golf')
    into matches,modes,opponents,golf_days
  from (
    select r.game,r.guest as opponent from arcade_private.v8_turn_results r
      where r.host=who and r.finished_at>=start_at and r.finished_at<end_at
    union all
    select r.game,r.host as opponent from arcade_private.v8_turn_results r
      where r.guest=who and r.finished_at>=start_at and r.finished_at<end_at
    union all
    select 'golf'::text,null::uuid from arcade_private.v81_golf_mastery_days d
      where d.player=who and d.day>=selected_week and d.day<selected_week+7
  ) results;

  for quest in select * from (values
    ('first-match',matches,1,40),
    ('two-modes',modes,2,70),
    ('two-rivals',opponents,2,60),
    ('golf-days',golf_days,2,65)
  ) q(id,progress,target,xp)
  loop
    reward_key := 'weekly:'||to_char(selected_week,'YYYY-MM-DD')||':'||quest.id;
    if action='claim' and quest.id=quest_id then
      if quest.progress<quest.target then raise exception 'Finish this quest before claiming it.'; end if;
      insert into arcade_private.v7_rewards(player,reward,xp) values (who,reward_key,quest.xp) on conflict do nothing;
      claimed_now := found;
    end if;
    result := result || jsonb_build_array(jsonb_build_object(
      'id',quest.id,'progress',least(quest.progress,quest.target),'target',quest.target,'xp',quest.xp,
      'claimed',exists (select 1 from arcade_private.v7_rewards r where r.player=who and r.reward=reward_key)
    ));
  end loop;

  return jsonb_build_object('week',to_char(selected_week,'YYYY-MM-DD'),
    'current',to_char(current_week,'YYYY-MM-DD'),'previous',to_char(current_week-7,'YYYY-MM-DD'),
    'quests',result,'claimedNow',claimed_now);
end;
$$;

revoke all on function public.arcade_v8_weekly_quests(text,date,text) from public,anon,authenticated;
grant execute on function public.arcade_v8_weekly_quests(text,date,text) to authenticated;
commit;
