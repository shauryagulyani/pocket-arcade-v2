begin;
create table if not exists arcade_private.v81_live_rematches (
  original uuid primary key references public.arcade_live_rooms(lobby_id) on delete cascade,
  host_wants boolean not null default false,
  guest_wants boolean not null default false,
  replacement uuid unique references public.arcade_live_rooms(lobby_id) on delete set null
);
alter table arcade_private.v81_live_rematches enable row level security;
revoke all on arcade_private.v81_live_rematches from public,anon,authenticated;

create or replace function public.arcade_v81_live_rematch(action text default 'get', lobby_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  original_room public.arcade_live_rooms;
  vote arcade_private.v81_live_rematches;
  new_room uuid;
  available boolean := false;
begin
  perform arcade_private.require_username();
  if action is null or action not in ('get','ready','cancel','open') then raise exception 'Unknown rematch action.'; end if;
  select * into original_room from public.arcade_live_rooms r where r.lobby_id=$2 and who in (r.host_id,r.guest_id);
  if not found then raise exception 'Rematch unavailable.'; end if;
  if action in ('ready','cancel') then
    perform pg_advisory_xact_lock(hashtextextended(original_room.host_id::text,992031));
    select * into original_room from public.arcade_live_rooms r where r.lobby_id=$2 and who in (r.host_id,r.guest_id) for update;
    if not found then raise exception 'Rematch unavailable.'; end if;
  end if;
  if original_room.game not in ('rocket-arena','obstacle-royale','hoops') or original_room.guest_id is null
    or original_room.expires_at<=now() or arcade_private.v7_blocked(original_room.host_id,original_room.guest_id)
    or not arcade_private.are_friends(original_room.host_id,original_room.guest_id)
    or exists(select 1 from public.arcade_profiles p where p.id in (original_room.host_id,original_room.guest_id)
      and p.banned_until>now()) then raise exception 'Rematch unavailable.'; end if;
  if original_room.snapshot->'done' is distinct from 'true'::jsonb then raise exception 'Finish the match first.'; end if;

  select * into vote from arcade_private.v81_live_rematches v where v.original=$2;
  if vote.replacement is not null then
    select exists(select 1 from public.arcade_live_rooms r where r.lobby_id=vote.replacement and not r.closed
      and r.expires_at>now() and r.guest_id=original_room.guest_id) into available;
  end if;
  if action='open' then
    if not available then raise exception 'Both players must accept a current rematch.'; end if;
    return jsonb_build_object('room',public.arcade_lobby('get','live',lobby_id=>vote.replacement));
  end if;
  if action in ('ready','cancel') and not available then
    if vote.replacement is not null then
      delete from arcade_private.v81_live_rematches where original=$2;
    end if;
    insert into arcade_private.v81_live_rematches as v(original,host_wants,guest_wants)
      values($2,who=original_room.host_id and action='ready',who=original_room.guest_id and action='ready')
      on conflict(original) do update set
        host_wants=case when who=original_room.host_id then action='ready' else v.host_wants end,
        guest_wants=case when who=original_room.guest_id then action='ready' else v.guest_wants end
      returning * into vote;
    if vote.host_wants and vote.guest_wants then
      if (select count(*) from public.arcade_live_rooms r where r.host_id=original_room.host_id and not r.closed
          and r.lobby_id<>$2 and r.expires_at>now())>=3 then raise exception 'The host needs to close an existing room first.'; end if;
      insert into public.arcade_live_rooms(game,host_id,guest_id,visibility,started)
        values(original_room.game,original_room.host_id,original_room.guest_id,'invite',false) returning arcade_live_rooms.lobby_id into new_room;
      insert into arcade_private.v7_invite_rooms(lobby,expires_at) values(new_room,now()+interval '24 hours');
      update public.arcade_live_rooms r set closed=true where r.lobby_id=$2;
      update arcade_private.v81_live_rematches v set replacement=new_room where v.original=$2 returning * into vote;
      available:=true;
    end if;
  end if;
  return jsonb_build_object('you',coalesce((vote.replacement is null or available)
     and case when who=original_room.host_id then vote.host_wants else vote.guest_wants end,false),
    'opponent',coalesce((vote.replacement is null or available)
     and case when who=original_room.host_id then vote.guest_wants else vote.host_wants end,false),
    'created',available);
end;
$$;
revoke all on function public.arcade_v81_live_rematch(text,uuid) from public,anon,authenticated;
grant execute on function public.arcade_v81_live_rematch(text,uuid) to authenticated;
commit;
