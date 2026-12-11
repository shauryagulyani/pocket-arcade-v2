begin;

create function public.arcade_v84_event_watch(reference uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  who uuid := auth.uid();
  stamp timestamptz := statement_timestamp();
  race arcade_private.v83_mtb_rooms;
  cup arcade_private.v84_events;
  phase text;
begin
  perform arcade_private.require_username();
  select e.* into cup from arcade_private.v84_event_heats h
    join arcade_private.v84_events e on e.id=h.event
    where h.room=reference and h.round=e.phase;
  if cup.id is null or not coalesce(arcade_private.v84_can_enter_event(cup,who),false)
    or (cup.club is null and not exists(select 1 from arcade_private.v84_event_entries m where m.event=cup.id and m.player=who)) then
    raise exception 'This tournament heat is unavailable.';
  end if;
  select r.* into race from arcade_private.v83_mtb_rooms r where r.id=reference and r.expires_at>stamp;
  if race.id is null then raise exception 'This tournament heat has closed.'; end if;
  phase:=case when race.start_at is null then 'lobby' when stamp<race.start_at then 'countdown'
    when stamp>=race.start_at+interval '5 minutes' or not exists(
      select 1 from arcade_private.v83_mtb_results f join arcade_private.v83_mtb_members m on m.room=f.room and m.player=f.player
      where f.room=race.id and f.round=race.round and f.score is null and not m.left_room) then 'results'
    else 'racing' end;
  return jsonb_build_object('id',race.id,'track',race.track,'round',race.round,'mode','event','visibility','private',
    'server',stamp,'start',race.start_at,'phase',phase,'host',false,'riders',(
      select coalesce(jsonb_agg(jsonb_build_object('key',m.seat_key,'name',p.username,'bike',m.bike,'score',f.score,
        'ready',m.ready,'host',m.player=race.host,'connected',not m.left_room and m.seen_at>stamp-interval '15 seconds',
        'pose',case when m.pose_at>stamp-interval '4 seconds' and not m.left_room then m.pose end)
        order by m.joined_at),'[]')
      from arcade_private.v83_mtb_members m join public.arcade_profiles p on p.id=m.player
      left join arcade_private.v83_mtb_results f on f.room=m.room and f.player=m.player and f.round=race.round
      where m.room=race.id and (not m.left_room or f.score is not null)
        and coalesce(p.banned_until<=stamp,true) and not arcade_private.v7_blocked(who,m.player)
    ));
end;
$$;

revoke all on function public.arcade_v84_event_watch(uuid) from public,anon,authenticated;
grant execute on function public.arcade_v84_event_watch(uuid) to authenticated;

commit;
