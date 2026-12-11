begin;

create index v83_mtb_public_ranks on arcade_private.v83_mtb_results(track,score,finished_at,player)
  where score is not null;

create function public.arcade_v83_mtb_rankings(course text, board text default 'weekly')
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  who uuid := auth.uid();
  week_start timestamptz := date_trunc('week',now() at time zone 'UTC') at time zone 'UTC';
begin
  perform arcade_private.require_username();
  if course is null or course not in ('pinewood','redstone','adelaide','frozen','gravity','midnight')
    or board is null or board not in ('weekly','all') then raise exception 'Choose a ranked trail and period.'; end if;
  return (
    with best as (
      select distinct on (f.player) f.player,p.username,f.score,f.bike,f.finished_at
      from arcade_private.v83_mtb_results f
      join arcade_private.v83_mtb_rooms r on r.id=f.room and r.visibility='public'
      join public.arcade_profiles p on p.id=f.player
      where f.track=course and f.score is not null
        and p.username is not null and (p.banned_until is null or p.banned_until<=now())
        and (board='all' or f.finished_at>=week_start)
      order by f.player,f.score,f.finished_at,f.ticket
    ), top as (
      select * from best order by score,finished_at,player limit 20
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'rider',username,'score',score,'bike',bike,'mine',player=who
    ) order by score,finished_at,player),'[]') from top
  );
end;
$$;

revoke all on function public.arcade_v83_mtb_rankings(text,text) from public,anon,authenticated;
grant execute on function public.arcade_v83_mtb_rankings(text,text) to authenticated;

commit;
