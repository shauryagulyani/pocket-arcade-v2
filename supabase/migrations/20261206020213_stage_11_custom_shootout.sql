begin;

alter table public.arcade_mp_rooms
  add column if not exists shootout_rounds smallint not null default 5 check (shootout_rounds between 1 and 5),
  add column if not exists shootout_timing text not null default 'standard' check (shootout_timing in ('relaxed','standard','precision'));

create or replace function arcade_private.v8_shootout_green(timing text)
returns integer language sql immutable set search_path = '' as $$
  select case timing when 'relaxed' then 70 when 'precision' then 30 else 45 end;
$$;

create or replace function arcade_private.v8_shootout_scoring()
returns trigger language plpgsql set search_path = '' as $$
declare
  previous_moves integer;
  release_ms integer;
  difference integer;
  score integer;
  outside_window integer;
begin
  if new.game<>'shootout' or new.moves is not distinct from old.moves then return new; end if;
  previous_moves := jsonb_array_length(old.moves);
  if previous_moves>=new.shootout_rounds*2 then raise exception 'Match complete'; end if;
  if jsonb_array_length(new.moves)<>previous_moves+1 then raise exception 'Invalid shot'; end if;
  release_ms := (new.moves->previous_moves->>'ms')::integer;
  difference := abs(release_ms - (650+((previous_moves/2)*65)));
  outside_window := case new.shootout_timing when 'relaxed' then 140 when 'precision' then 75 else 110 end;
  score := case when difference<=arcade_private.v8_shootout_green(new.shootout_timing) then 3
                when difference<=outside_window then 2 else 0 end;
  new.moves := jsonb_set(new.moves,array[previous_moves::text,'points'],to_jsonb(score));
  return new;
end;
$$;

drop trigger if exists v8_shootout_scoring on public.arcade_mp_rooms;
create trigger v8_shootout_scoring before update of moves on public.arcade_mp_rooms
for each row execute function arcade_private.v8_shootout_scoring();

create or replace view arcade_private.rooms as
  select 'turn'::text as engine, r.lobby_id, r.code, r.game, r.host_id as host, r.guest_id as guest,
    r.visibility, r.host_ready, r.guest_ready, r.started, r.expires_at, r.expires_at as join_until, r.created_at,
    case when r.closed then 'closed'
      when (r.game='shootout' and jsonb_array_length(r.moves)>=r.shootout_rounds*2)
        or (r.game not in ('chess','shootout') and jsonb_array_length(r.moves)>=2) then 'result'
      when r.started and r.guest_id is not null then 'playing' else 'lobby' end as phase
    from public.arcade_mp_rooms r
  union all
  select 'live', r.lobby_id, r.code, r.game, r.host_id, r.guest_id,
    r.visibility, r.host_ready, r.guest_ready, r.started, r.expires_at, r.expires_at, r.created_at,
    case when r.closed then 'closed' when r.snapshot->>'done'='true' then 'result'
      when r.started and r.guest_id is not null then 'playing' else 'lobby' end
    from public.arcade_live_rooms r
  union all
  select 'webgl', r.lobby_id, r.code, 'buildbattle', r.host, r.guest,
    r.visibility, r.host_ready, r.guest_ready, r.phase in ('playing','result'),
    greatest(r.host_seen,r.guest_seen) + interval '24 hours', r.host_seen + interval '2 minutes',
    r.created_at, r.phase
    from public.arcade_webgl_rooms r;

create or replace function arcade_private.v8_copy_rematch_rules()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.next_lobby is null then return new; end if;
  update public.arcade_mp_rooms r set shootout_rounds=original.shootout_rounds,shootout_timing=original.shootout_timing
    from public.arcade_mp_rooms original where r.lobby_id=new.next_lobby and original.lobby_id=new.original and r.game='shootout';
  return new;
end;
$$;

drop trigger if exists v8_copy_rematch_rules on arcade_private.v8_rematches;
create trigger v8_copy_rematch_rules after update of next_lobby on arcade_private.v8_rematches
for each row execute function arcade_private.v8_copy_rematch_rules();

create or replace function public.arcade_v8_shootout(
  action text default 'get', lobby_id uuid default null, visibility text default null,
  rounds integer default 5, timing text default 'standard'
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  result jsonb;
  settings public.arcade_mp_rooms;
begin
  perform arcade_private.require_username();
  if action='create' then
    if rounds is null or rounds not between 1 and 5 or timing is null or timing not in ('relaxed','standard','precision') then
      raise exception 'Choose a valid round count and timing window.';
    end if;
    result := public.arcade_v7_create_room('turn','shootout',visibility);
    update public.arcade_mp_rooms r set shootout_rounds=rounds,shootout_timing=timing
      where r.lobby_id=(result->>'id')::uuid;
    return result;
  end if;
  if action is distinct from 'get' then raise exception 'Unknown shootout action.'; end if;
  select * into settings from public.arcade_mp_rooms r where r.lobby_id=$2 and r.game='shootout'
    and who in (r.host_id,r.guest_id) and r.expires_at>now();
  if not found then raise exception 'Shootout unavailable.'; end if;
  return jsonb_build_object('rounds',settings.shootout_rounds,'timing',settings.shootout_timing,
    'green',arcade_private.v8_shootout_green(settings.shootout_timing));
end;
$$;

revoke all on function arcade_private.v8_shootout_green(text), arcade_private.v8_shootout_scoring(),
  arcade_private.v8_copy_rematch_rules(), public.arcade_v8_shootout(text,uuid,text,integer,text) from public,anon,authenticated;
grant execute on function public.arcade_v8_shootout(text,uuid,text,integer,text) to authenticated;

commit;
