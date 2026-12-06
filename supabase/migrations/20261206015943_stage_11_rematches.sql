begin;

create table if not exists arcade_private.v8_rematches (
  original uuid primary key references public.arcade_mp_rooms(lobby_id) on delete cascade,
  host_ready boolean not null default false,
  guest_ready boolean not null default false,
  next_lobby uuid unique references public.arcade_mp_rooms(lobby_id) on delete set null,
  updated_at timestamptz not null default clock_timestamp()
);
alter table arcade_private.v8_rematches enable row level security;
revoke all on arcade_private.v8_rematches from public,anon,authenticated;

create or replace function public.arcade_v8_rematch(
  action text default 'get', lobby_id uuid default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  previous arcade_private.rooms;
  ballot arcade_private.v8_rematches;
  next_id uuid;
  next_room jsonb;
  next_available boolean := false;
begin
  perform arcade_private.require_username();
  if action is null or action not in ('get','ready','cancel','open') then raise exception 'Unknown rematch action.'; end if;
  select * into previous from arcade_private.rooms r where r.engine='turn' and r.lobby_id=$2
    and who in (r.host,r.guest) and r.expires_at>now();
  if not found or previous.guest is null or previous.game='chess' then raise exception 'Rematch unavailable.'; end if;
  if action in ('ready','cancel') then
    perform pg_advisory_xact_lock(hashtextextended(previous.host::text,82371));
    perform 1 from public.arcade_mp_rooms r where r.lobby_id=$2 for update;
    select * into previous from arcade_private.rooms r where r.engine='turn' and r.lobby_id=$2;
    if previous.guest is null or who not in (previous.host,previous.guest) or previous.expires_at<=now() then
      raise exception 'Rematch unavailable.';
    end if;
    perform arcade_private.v7_lock_players(previous.host,previous.guest);
  end if;
  if arcade_private.v7_blocked(previous.host,previous.guest)
     or (previous.visibility='friends' and not arcade_private.are_friends(previous.host,previous.guest))
     or exists (select 1 from public.arcade_profiles p where p.id in (previous.host,previous.guest) and p.banned_until>now()) then
    raise exception 'Rematch unavailable.';
  end if;
  select * into ballot from arcade_private.v8_rematches v where v.original=$2;
  if previous.phase<>'result' and ballot.original is null then raise exception 'Finish the match first.'; end if;
  if ballot.next_lobby is not null then
    select exists (select 1 from public.arcade_mp_rooms r join arcade_private.v8_quick_play_matches p on p.lobby=r.lobby_id
      where p.lobby=ballot.next_lobby and not r.closed and r.expires_at>now() and (r.started or p.ready_until>now()))
      into next_available;
    if not next_available and action in ('ready','cancel') then
      update public.arcade_mp_rooms r set closed=true where r.lobby_id=ballot.next_lobby and not r.closed;
      update arcade_private.v8_rematches v set next_lobby=null,host_ready=false,guest_ready=false
        where v.original=$2 returning * into ballot;
    end if;
  end if;
  if action in ('ready','cancel') then
    if ballot.next_lobby is not null then
      if action='cancel' then raise exception 'The rematch lobby has already been created.'; end if;
    else
      insert into arcade_private.v8_rematches as v(original,host_ready,guest_ready) values
        ($2,who=previous.host and action='ready',who=previous.guest and action='ready')
      on conflict (original) do update
        set host_ready=case when who=previous.host then action='ready' else v.host_ready end,
          guest_ready=case when who=previous.guest then action='ready' else v.guest_ready end,
          updated_at=clock_timestamp()
      returning * into ballot;

      if ballot.host_ready and ballot.guest_ready then
        -- Archive the finished room as closed while retaining its result and moves.
        update public.arcade_mp_rooms m set closed=true where m.lobby_id=$2;
        if (select count(*) from public.arcade_mp_rooms m
          where m.host_id=previous.host and not m.closed and m.expires_at>now())>=3 then
          raise exception 'The host needs to close an existing room first.';
        end if;
        insert into public.arcade_mp_rooms (game,host_id,guest_id,visibility,started)
          values (previous.game,previous.host,previous.guest,previous.visibility,false) returning arcade_mp_rooms.lobby_id into next_id;
        insert into arcade_private.v7_invite_rooms (lobby,expires_at) values (next_id,now()+interval '2 hours');
        insert into arcade_private.v8_quick_play_matches(lobby,host,guest,mode)
          values (next_id,previous.host,previous.guest,case when previous.visibility='friends' then 'friends' else 'casual' end);
        update arcade_private.v8_rematches v set next_lobby=next_id where v.original=$2 returning * into ballot;
        next_available := true;
      end if;
    end if;
  end if;
  if action='open' then
    if not next_available then raise exception 'Both players need to accept a current rematch.'; end if;
    next_room := public.arcade_lobby('get',engine=>'turn',lobby_id=>ballot.next_lobby);
    if next_room->>'phase'='closed' then raise exception 'The rematch room is closed.'; end if;
    return jsonb_build_object('room',next_room);
  end if;
  return jsonb_build_object(
    'you',coalesce((ballot.next_lobby is null or next_available) and
      case when who=previous.host then ballot.host_ready else ballot.guest_ready end,false),
    'opponent',coalesce((ballot.next_lobby is null or next_available) and
      case when who=previous.host then ballot.guest_ready else ballot.host_ready end,false),
    'created',next_available
  );
end;
$$;

revoke all on function public.arcade_v8_rematch(text,uuid) from public,anon,authenticated;
grant execute on function public.arcade_v8_rematch(text,uuid) to authenticated;

commit;
