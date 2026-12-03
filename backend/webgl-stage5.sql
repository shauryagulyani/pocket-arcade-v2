
begin;

create table if not exists public.arcade_webgl_rooms (
  code text primary key default substr(replace(gen_random_uuid()::text, '-', ''), 1, 20),
  host uuid not null references auth.users(id) on delete cascade,
  guest uuid references auth.users(id) on delete cascade,
  host_seen timestamptz not null default clock_timestamp(),
  guest_seen timestamptz,
  host_ready boolean not null default false,
  guest_ready boolean not null default false,
  round integer not null default 0,
  phase text not null default 'lobby' check (phase in ('lobby', 'playing', 'result', 'closed')),
  created_at timestamptz not null default clock_timestamp(),
  frame jsonb,
  world jsonb,
  frame_rev integer not null default 0,
  world_rev integer not null default 0,
  guest_input jsonb,
  ack bigint not null default 0,
  check (host is distinct from guest)
);
alter table public.arcade_webgl_rooms enable row level security;
revoke all on table public.arcade_webgl_rooms from public, anon, authenticated;
create index if not exists arcade_webgl_host_idx on public.arcade_webgl_rooms(host);
create index if not exists arcade_webgl_guest_idx on public.arcade_webgl_rooms(guest);

create or replace function public.arcade_webgl_room(
  action text, room_code text default null, payload jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  ts timestamptz := clock_timestamp();
  r public.arcade_webgl_rooms;
  seat integer;
  since_peer numeric;
  data jsonb;
  command jsonb;
  n bigint;
  seen_frame integer := -1;
  seen_world integer := -1;
  accepted bigint;
  part jsonb;
begin
  if who is null then raise exception 'Sign in required'; end if;
  if action is null or action not in ('create','join','sync','ready','leave') then raise exception 'Unknown room action'; end if;
  if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text) > 90000 then
    raise exception 'Invalid room request';
  end if;

  if action = 'create' then
    -- Serialize creation by this account, including requests from multiple tabs.
    perform pg_advisory_xact_lock(hashtextextended(who::text, 42));
    delete from public.arcade_webgl_rooms where greatest(host_seen, guest_seen) < ts - interval '24 hours';
    if (select count(*) from public.arcade_webgl_rooms
        where host = who and created_at >= ts - interval '2 minutes') >= 6 then
      raise exception 'Wait before creating another room';
    end if;
    insert into public.arcade_webgl_rooms(host) values (who) returning * into r;
    seat := 0;
  else
    if room_code is null or room_code !~ '^[0-9a-f]{20}$' then raise exception 'Invalid room code'; end if;
    select * into r from public.arcade_webgl_rooms where code = room_code for update;
    if not found then raise exception 'Room unavailable'; end if;
    if r.host = who then seat := 0;
    elsif r.guest = who then seat := 1;
    elsif action = 'join' and r.phase = 'lobby' and r.guest is null
          and r.host_seen >= ts - interval '2 minutes' then
      r.guest := who;
      seat := 1;
    else raise exception 'Room unavailable';
    end if;
    if greatest(r.host_seen, r.guest_seen) < ts - interval '24 hours' then raise exception 'Room expired'; end if;

    if action = 'sync' then
      if (case when seat = 0 then r.host_seen else r.guest_seen end) > ts - interval '65 milliseconds' then
        raise exception 'Too many room updates';
      end if;
      if (payload ->> 'knownFrame') ~ '^[0-9]{1,9}$' then seen_frame := (payload ->> 'knownFrame')::integer; end if;
      if (payload ->> 'knownWorld') ~ '^[0-9]{1,9}$' then seen_world := (payload ->> 'knownWorld')::integer; end if;
    end if;

    if r.phase <> 'closed' then
      if seat = 0 then r.host_seen := ts; else r.guest_seen := ts; end if;
      if action = 'leave' then
        r.phase := 'closed';
        r.guest_input := null;
      elsif action in ('ready', 'join') then
        if action = 'ready' and r.phase in ('lobby', 'result') then
          if jsonb_typeof(payload -> 'ready') is distinct from 'boolean' then raise exception 'Invalid ready status'; end if;
          if seat = 0 then r.host_ready := (payload ->> 'ready')::boolean;
          else r.guest_ready := (payload ->> 'ready')::boolean;
          end if;
        end if;
        if r.phase in ('lobby', 'result') and r.host_ready and r.guest_ready and r.guest is not null
           and least(r.host_seen, r.guest_seen) >= ts - interval '5 seconds' then
          r.round := r.round + 1;
          r.phase := 'playing';
          r.frame := null;
          r.world := null;
          r.guest_input := null;
          r.ack := 0;
          r.frame_rev := r.frame_rev + 1;
          r.world_rev := r.world_rev + 1;
        end if;
      elsif action = 'sync' then
        if r.phase = 'playing' and (payload ->> 'round') = r.round::text then
          if seat = 1 and payload ? 'input' then
            data := payload -> 'input';
            if jsonb_typeof(data) is distinct from 'object' or octet_length(data::text) > 3600
               or coalesce(data ->> 'keys', '') !~ '^[0-9]{1,3}$'
               or coalesce(data ->> 'yaw', '') !~ '^-?[0-9]{1,2}(\.[0-9]{1,6})?$'
               or coalesce(data ->> 'pitch', '') !~ '^-?[0-9](\.[0-9]{1,6})?$'
               or coalesce(data ->> 'slot', '') !~ '^[1-6]$'
               or jsonb_typeof(data -> 'build') is distinct from 'boolean'
               or jsonb_typeof(data -> 'actions') is distinct from 'array' then raise exception 'Invalid player input';
            end if;
            if (data ->> 'keys')::integer > 63 or abs((data ->> 'yaw')::numeric) > 6.284
               or (data ->> 'pitch')::numeric not between -.361 and .831
               or jsonb_array_length(data -> 'actions') > 12 then raise exception 'Invalid player input';
            end if;
            n := 0;
            for command in select value from jsonb_array_elements(data -> 'actions') loop
              if jsonb_typeof(command) is distinct from 'object'
                 or coalesce(command ->> 'id', '') !~ '^[1-9][0-9]{0,15}$'
                 or coalesce(command ->> 'kind', '') not in ('jump','use','place','edit')
                 or octet_length(command::text) > 290 then raise exception 'Invalid player action'; end if;
              if (command ->> 'id')::bigint <= n or (command ->> 'id')::bigint > 9007199254740991
                then raise exception 'Invalid action sequence'; end if;
              n := (command ->> 'id')::bigint;
            end loop;
            r.guest_input := data;
          elsif seat = 0 and payload ? 'frame' then
            data := payload -> 'frame';
            if jsonb_typeof(data) is distinct from 'object' or octet_length(data::text) > 35000
               or jsonb_typeof(data -> 'p') is distinct from 'array'
               or jsonb_typeof(data -> 'match') is distinct from 'object'
               or jsonb_typeof(data -> 'paint') is distinct from 'array'
               or jsonb_typeof(data -> 'effects') is distinct from 'array'
               or coalesce(data #>> '{match,phase}', '') not in ('countdown','play','result')
               or coalesce(payload ->> 'ack', '') !~ '^[0-9]{1,16}$' then
              raise exception 'Invalid host frame';
            end if;
            if jsonb_array_length(data -> 'p') <> 2 or jsonb_array_length(data -> 'paint') > 32
               or jsonb_array_length(data -> 'effects') > 28 then raise exception 'Invalid host frame'; end if;
            if jsonb_typeof(data -> 'time') is distinct from 'number'
               or jsonb_typeof(data #> '{match,remaining}') is distinct from 'number' then
              raise exception 'Invalid room clock';
            end if;
            for part in select value from jsonb_array_elements(data -> 'p') loop
              if jsonb_typeof(part -> 'x') is distinct from 'number'
                 or jsonb_typeof(part -> 'y') is distinct from 'number'
                 or jsonb_typeof(part -> 'h') is distinct from 'number'
                 or jsonb_typeof(part -> 'a') is distinct from 'number'
                 or coalesce(part ->> 'slot', '') !~ '^[1-6]$'
                 or coalesce(part ->> 'score', '') !~ '^([0-9]|10)$'
                 or jsonb_typeof(part -> 'materials') is distinct from 'array' then raise exception 'Invalid player frame'; end if;
              if jsonb_array_length(part -> 'materials') <> 3
                 or (part ->> 'x')::numeric not between 0 and 56
                 or (part ->> 'y')::numeric not between 0 and 56 then raise exception 'Invalid player frame'; end if;
            end loop;
            for part in select value from jsonb_array_elements(data -> 'paint') loop
              if coalesce(part ->> 'slot', '') !~ '^[2-6]$'
                 or jsonb_typeof(part #> '{volley,id}') is distinct from 'number' then raise exception 'Invalid paint state'; end if;
            end loop;
            for part in select value from jsonb_array_elements(data -> 'effects') loop
              if (part ->> 'kind') = 'harvest' then
                if coalesce(part ->> 'material', '') !~ '^[0-2]$' then raise exception 'Invalid harvest effect'; end if;
              elsif coalesce(part ->> 'kind', '') not in ('splash','tag') or coalesce(part ->> 'material', '') !~ '^[2-6]$' then
                raise exception 'Invalid paint effect';
              end if;
            end loop;
            accepted := (payload ->> 'ack')::bigint;
            if accepted < r.ack or accepted > 9007199254740991 then raise exception 'Invalid host acknowledgement'; end if;
            if payload ? 'world' then
              if jsonb_typeof(payload #> '{world,tiles}') is distinct from 'array'
                 or jsonb_typeof(payload #> '{world,nodes}') is distinct from 'array' then raise exception 'Invalid arena'; end if;
              if jsonb_array_length(payload #> '{world,tiles}') > 240
                 or jsonb_array_length(payload #> '{world,nodes}') <> 9 then raise exception 'Invalid arena'; end if;
              for part in select value from jsonb_array_elements(payload #> '{world,tiles}') loop
                if coalesce(part ->> 'x', '') !~ '^([0-9]|1[0-3])$' or coalesce(part ->> 'y', '') !~ '^([0-9]|1[0-3])$'
                   or coalesce(part ->> 'l', '') !~ '^([0-9]|1[01])$' or coalesce(part ->> 'r', '') !~ '^[0-3]$'
                   or coalesce(part ->> 'k', '') !~ '^[1-4]$' or coalesce(part ->> 'owner', '') !~ '^[01]$'
                   or coalesce(part ->> 'material', '0') !~ '^[0-2]$'
                   or coalesce(part ->> 'mask', '0') !~ '^[0-9]{1,3}$' then raise exception 'Invalid structure'; end if;
              end loop;
              r.world := payload -> 'world';
              r.world_rev := r.world_rev + 1;
            elsif r.world is null then raise exception 'Initial arena required';
            end if;
            r.frame := data;
            r.frame_rev := r.frame_rev + 1;
            r.ack := accepted;
            if (data #>> '{match,phase}') = 'result' then
              r.phase := 'result';
              r.host_ready := false;
              r.guest_ready := false;
              r.guest_input := null;
            end if;
          end if;
        end if;
        -- Both players may already be ready when a temporarily absent peer returns.
        if r.phase in ('lobby', 'result') and r.host_ready and r.guest_ready and r.guest is not null
           and least(r.host_seen, r.guest_seen) >= ts - interval '5 seconds' then
          r.round := r.round + 1;
          r.phase := 'playing';
          r.frame := null; r.world := null; r.guest_input := null; r.ack := 0;
          r.frame_rev := r.frame_rev + 1; r.world_rev := r.world_rev + 1;
        end if;
      else raise exception 'Unknown room action';
      end if;
    end if;

    update public.arcade_webgl_rooms set guest = r.guest, host_seen = r.host_seen,
      guest_seen = r.guest_seen, host_ready = r.host_ready, guest_ready = r.guest_ready,
      round = r.round, phase = r.phase, frame = r.frame, world = r.world,
      frame_rev = r.frame_rev, world_rev = r.world_rev, guest_input = r.guest_input, ack = r.ack
      where code = r.code;
  end if;

  since_peer := extract(epoch from ts - (case when seat = 0 then r.guest_seen else r.host_seen end));
  return jsonb_strip_nulls(jsonb_build_object(
    'code', r.code, 'seat', seat, 'phase', r.phase, 'round', r.round, 'ack', r.ack,
    'frameRev', r.frame_rev, 'worldRev', r.world_rev, 'peerAge', since_peer,
    'players', jsonb_build_array(
      jsonb_build_object('name', 'Player-' || upper(substr(md5(r.host::text), 1, 10)), 'ready', r.host_ready),
      case when r.guest is not null then jsonb_build_object(
        'name', 'Player-' || upper(substr(md5(r.guest::text), 1, 10)), 'ready', r.guest_ready) end
    ),
    'input', case when seat = 0 and since_peer < 5 then r.guest_input end,
    'frame', case when r.frame_rev <> seen_frame and not (seat = 0 and action = 'sync' and payload ? 'frame') then r.frame end,
    'world', case when r.world_rev <> seen_world and not (seat = 0 and action = 'sync' and payload ? 'world') then r.world end
  ));
end;
$$;

revoke execute on function public.arcade_webgl_room(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.arcade_webgl_room(text, text, jsonb) to authenticated;

commit;
