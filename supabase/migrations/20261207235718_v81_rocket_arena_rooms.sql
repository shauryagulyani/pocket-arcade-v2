begin;

alter table public.arcade_live_rooms drop constraint if exists arcade_live_rooms_game_check;
alter table public.arcade_live_rooms add constraint arcade_live_rooms_game_check
  check (game in ('hoops','pong','drift','mtb','golf','tetris','checkers','build','rocket-arena'));

create or replace function public.arcade_v81_rocket_room()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  room uuid;
begin
  perform arcade_private.require_username();
  perform pg_advisory_xact_lock(hashtextextended(who::text,992031));
  perform arcade_private.v7_social_limit(who,'rocket-room',12);
  delete from public.arcade_live_rooms where host_id=who and expires_at<now();
  if (select count(*) from public.arcade_live_rooms where host_id=who and not closed)>=3 then
    raise exception 'Close an existing live room first.';
  end if;
  insert into public.arcade_live_rooms(game,host_id,visibility,started)
    values('rocket-arena',who,'invite',false) returning lobby_id into room;
  insert into arcade_private.v7_invite_rooms(lobby,expires_at) values(room,now()+interval '24 hours');
  return public.arcade_lobby('get','live',lobby_id=>room);
end;
$$;

create or replace function arcade_private.v81_guard_rocket_sync()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.game<>'rocket-arena' or new.closed or not new.started then return new; end if;
  if new.guest_id is not null and (
      arcade_private.v7_blocked(new.host_id,new.guest_id)
      or exists(select 1 from public.arcade_profiles p where p.id in (new.host_id,new.guest_id) and p.banned_until>now())
    ) then raise exception 'Rocket Arena opponent is unavailable.'; end if;
  if new.snapshot is distinct from old.snapshot and (
      octet_length(new.snapshot::text)>5600 or new.snapshot->>'game' is distinct from 'rocket-arena'
      or new.snapshot->'version' is distinct from '1'::jsonb or jsonb_typeof(new.snapshot->'state') is distinct from 'object'
    ) then raise exception 'Invalid Rocket Arena snapshot.'; end if;
  if new.guest_input is distinct from old.guest_input and (
      octet_length(new.guest_input::text)>200 or (new.guest_input-array['drive','turn','jump','boost'])<>'{}'::jsonb
      or jsonb_typeof(new.guest_input->'drive') is distinct from 'number'
      or jsonb_typeof(new.guest_input->'turn') is distinct from 'number'
      or jsonb_typeof(new.guest_input->'jump') is distinct from 'boolean'
      or jsonb_typeof(new.guest_input->'boost') is distinct from 'boolean'
      or abs((new.guest_input->>'drive')::numeric)>1 or abs((new.guest_input->>'turn')::numeric)>1
    ) then raise exception 'Invalid Rocket Arena controls.'; end if;
  return new;
end;
$$;

drop trigger if exists v81_guard_rocket_sync on public.arcade_live_rooms;
create trigger v81_guard_rocket_sync before update of snapshot,guest_input on public.arcade_live_rooms
for each row execute function arcade_private.v81_guard_rocket_sync();
revoke all on function arcade_private.v81_guard_rocket_sync(),public.arcade_v81_rocket_room() from public,anon,authenticated;
grant execute on function public.arcade_v81_rocket_room() to authenticated;

commit;
