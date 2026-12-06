begin;

create table if not exists arcade_private.v8_quick_play_matches (
  lobby uuid primary key references public.arcade_mp_rooms(lobby_id) on delete cascade,
  host uuid not null references public.arcade_profiles(id) on delete cascade,
  guest uuid not null references public.arcade_profiles(id) on delete cascade,
  mode text not null check (mode in ('casual','friends')),
  ready_until timestamptz not null default (clock_timestamp()+interval '2 minutes'),
  check (host<>guest)
);
create index if not exists v8_quick_play_matches_host on arcade_private.v8_quick_play_matches(host);
create index if not exists v8_quick_play_matches_guest on arcade_private.v8_quick_play_matches(guest);
create index if not exists v8_quick_play_matches_ready on arcade_private.v8_quick_play_matches(ready_until);

create table if not exists arcade_private.v8_quick_play_queue (
  player uuid primary key references public.arcade_profiles(id) on delete cascade,
  game text not null check (game in ('shootout','moto')),
  mode text not null check (mode in ('casual','friends')),
  queued_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default (clock_timestamp()+interval '40 seconds'),
  lobby uuid references arcade_private.v8_quick_play_matches(lobby) on delete cascade
);
create index if not exists v8_quick_play_queue_lookup on arcade_private.v8_quick_play_queue(game,mode,queued_at)
  where lobby is null;
create index if not exists v8_quick_play_queue_expiry on arcade_private.v8_quick_play_queue(expires_at) where lobby is null;
create index if not exists v8_quick_play_queue_lobby on arcade_private.v8_quick_play_queue(lobby) where lobby is not null;
alter table arcade_private.v8_quick_play_matches enable row level security;
alter table arcade_private.v8_quick_play_queue enable row level security;
revoke all on arcade_private.v8_quick_play_matches,arcade_private.v8_quick_play_queue from public,anon,authenticated;

-- Existing direct invitations and friends-only rooms retain their seat rules.
create or replace function arcade_private.v7_guard_room_seat()
returns trigger language plpgsql set search_path = '' as $$
declare
  new_guest uuid;
  old_guest uuid;
  host_player uuid;
  pairing arcade_private.v8_quick_play_matches;
begin
  if tg_table_name='arcade_webgl_rooms' then
    new_guest:=new.guest; old_guest:=old.guest; host_player:=new.host;
  else
    new_guest:=new.guest_id; old_guest:=old.guest_id; host_player:=new.host_id;
  end if;
  if new_guest is null or new_guest is not distinct from old_guest then return new; end if;
  perform arcade_private.v7_lock_players(host_player,new_guest);
  if arcade_private.v7_blocked(host_player,new_guest) then raise exception 'Room unavailable'; end if;
  if new.visibility='friends' and not arcade_private.are_friends(host_player,new_guest) then raise exception 'Room unavailable'; end if;
  if tg_table_name='arcade_mp_rooms' then
    select * into pairing from arcade_private.v8_quick_play_matches where lobby=new.lobby_id;
    if found then
      if new_guest<>pairing.guest or host_player<>pairing.host or pairing.ready_until<=clock_timestamp()
        or (pairing.mode='friends' and not arcade_private.are_friends(host_player,new_guest)) then
        raise exception 'Room unavailable';
      end if;
      return new;
    end if;
  end if;
  if exists (select 1 from arcade_private.v7_invite_rooms where lobby=new.lobby_id) and not exists (
    select 1 from arcade_private.v7_game_invites
    where lobby=new.lobby_id and sender=host_player and recipient=new_guest and expires_at>clock_timestamp()
      and arcade_private.are_friends(host_player,new_guest)
  ) then
    raise exception 'A direct invitation is required for this room.';
  end if;
  return new;
end;
$$;

create or replace function arcade_private.v8_guard_quick_play_progress()
returns trigger language plpgsql set search_path = '' as $$
declare pairing arcade_private.v8_quick_play_matches;
begin
  if not new.started or (old.started and new.moves is not distinct from old.moves) then return new; end if;
  select * into pairing from arcade_private.v8_quick_play_matches where lobby=new.lobby_id;
  if not found then return new; end if;
  perform arcade_private.v7_lock_players(pairing.host,pairing.guest);
  if arcade_private.v7_blocked(pairing.host,pairing.guest)
     or (pairing.mode='friends' and not arcade_private.are_friends(pairing.host,pairing.guest))
     or exists (select 1 from public.arcade_profiles where id in (pairing.host,pairing.guest) and banned_until>now())
     or (not old.started and pairing.ready_until<=clock_timestamp()) then
    raise exception 'Quick Play room unavailable.';
  end if;
  return new;
end;
$$;

drop trigger if exists v8_quick_play_progress_guard on public.arcade_mp_rooms;
create trigger v8_quick_play_progress_guard before update of started,moves on public.arcade_mp_rooms
for each row execute function arcade_private.v8_guard_quick_play_progress();

create or replace function arcade_private.v8_quick_play_candidates(who uuid, game_id text, queue_mode text)
returns table (player uuid, queued_at timestamptz) language sql stable set search_path = '' as $$
  select q.player,q.queued_at from arcade_private.v8_quick_play_queue q
  join public.arcade_profiles p on p.id=q.player
  where q.game=game_id and q.mode=queue_mode and q.player<>who and q.lobby is null and q.expires_at>now()
    and coalesce(p.banned_until<=now(),true) and p.username is not null
    and not arcade_private.v7_blocked(who,q.player)
    and (queue_mode='casual' or arcade_private.are_friends(who,q.player));
$$;

create or replace function public.arcade_v8_quick_play(
  action text default 'get', game_id text default null, mode text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  ticket arcade_private.v8_quick_play_queue;
  pairing arcade_private.v8_quick_play_matches;
  r arcade_private.rooms;
  chosen_game text := game_id;
  chosen_mode text := mode;
  other_player uuid;
  room jsonb;
  waiting bigint;
  can_open boolean;
begin
  perform arcade_private.require_username();
  if action is null or action not in ('get','queue','check','cancel','open') then
    raise exception 'Unknown Quick Play action.';
  end if;
  if (game_id is not null and game_id not in ('shootout','moto'))
    or (mode is not null and mode not in ('casual','friends'))
    or (action='queue' and (game_id is null or mode is null)) then raise exception 'Choose a supported game and queue.'; end if;

  if action<>'get' then
    perform pg_advisory_xact_lock(hashtextextended('pocket-arcade-v8:quick-play',0));
    -- These cleanups touch only tickets and privately generated Quick Play rooms.
    delete from arcade_private.v8_quick_play_queue q where q.lobby is null and q.expires_at<=now();
    update public.arcade_mp_rooms m set closed=true
      from arcade_private.v8_quick_play_matches p
      where m.lobby_id=p.lobby and p.ready_until<=now() and not m.started and not m.closed;
    delete from arcade_private.v8_quick_play_queue q using public.arcade_mp_rooms m
      where q.lobby=m.lobby_id and (m.closed or m.expires_at<=now());
  end if;
  select * into ticket from arcade_private.v8_quick_play_queue q where q.player=who and (q.lobby is not null or q.expires_at>now());
  if ticket.lobby is not null then
    select * into pairing from arcade_private.v8_quick_play_matches p where p.lobby=ticket.lobby;
    select * into r from arcade_private.rooms x where x.engine='turn' and x.lobby_id=ticket.lobby;
    other_player := case when pairing.host=who then pairing.guest else pairing.host end;
    can_open := r.lobby_id is not null and r.expires_at>now() and r.phase<>'closed'
      and (r.started or pairing.ready_until>now()) and not arcade_private.v7_blocked(who,other_player)
      and (pairing.mode='casual' or arcade_private.are_friends(who,other_player))
      and exists (select 1 from public.arcade_profiles p where p.id=other_player and coalesce(p.banned_until<=now(),true));
    if action='open' then
      if not can_open then raise exception 'Quick Play room unavailable.'; end if;
      room := public.arcade_lobby(case when who=r.host or who=r.guest then 'get' else 'join' end,
        engine=>'turn',lobby_id=>case when who=r.host or who=r.guest then r.lobby_id end,
        room_code=>case when who<>r.host and who is distinct from r.guest then r.code end);
      return jsonb_build_object('status','matched','room',room,'game',ticket.game,'mode',ticket.mode);
    elsif action='cancel' or (action='queue' and r.phase='result') then
      if r.phase='playing' and can_open then raise exception 'Leave the current match before entering another queue.'; end if;
      if not r.started then update public.arcade_mp_rooms set closed=true where lobby_id=ticket.lobby and not started; end if;
      delete from arcade_private.v8_quick_play_queue q where q.lobby=ticket.lobby and (not r.started or q.player=who);
      ticket := null;
    elsif can_open then
      return jsonb_build_object('status','matched','game',ticket.game,'mode',ticket.mode,'phase',r.phase,'readyUntil',pairing.ready_until);
    elsif action<>'get' then
      delete from arcade_private.v8_quick_play_queue q where q.player=who;
      ticket := null;
    else
      ticket := null;
    end if;
  end if;

  if action='cancel' then
    delete from arcade_private.v8_quick_play_queue q where q.player=who and q.lobby is null;
    return jsonb_build_object('status','idle');
  end if;
  if action='open' then raise exception 'Quick Play room unavailable.'; end if;
  if action='queue' then
    if ticket.player is null or ticket.game<>game_id or ticket.mode<>mode then
      perform arcade_private.v7_social_limit(who,'quick-play',80);
    end if;
    insert into arcade_private.v8_quick_play_queue as q (player,game,mode) values (who,game_id,mode)
      on conflict (player) do update set game=excluded.game,mode=excluded.mode,expires_at=excluded.expires_at,
        queued_at=case when q.game=excluded.game and q.mode=excluded.mode then q.queued_at else excluded.queued_at end
      returning * into ticket;
  elsif action='check' and ticket.player is not null then
    update arcade_private.v8_quick_play_queue set expires_at=clock_timestamp()+interval '40 seconds' where player=who;
  end if;

  if ticket.player is not null then
    chosen_game := ticket.game;
    chosen_mode := ticket.mode;
  end if;
  if action in ('queue','check') and ticket.player is not null then
    select c.player into other_player from arcade_private.v8_quick_play_candidates(who,chosen_game,chosen_mode) c
      order by c.queued_at,c.player limit 1;
    if other_player is not null
       and not exists (select 1 from public.arcade_mp_rooms m where m.host_id=who and m.created_at>now()-interval '5 seconds')
       and (select count(*) from public.arcade_mp_rooms m where m.host_id=who and not m.closed and m.expires_at>now())<3 then
      room := public.arcade_v7_create_room('turn',chosen_game,'invite');
      insert into arcade_private.v8_quick_play_matches (lobby,host,guest,mode)
        values ((room->>'id')::uuid,who,other_player,chosen_mode) returning * into pairing;
      update arcade_private.v8_quick_play_queue set lobby=pairing.lobby where player in (who,other_player);
      return jsonb_build_object('status','matched','game',chosen_game,'mode',chosen_mode,'phase','lobby','readyUntil',pairing.ready_until);
    end if;
  end if;
  select count(*) into waiting from arcade_private.v8_quick_play_candidates(who,chosen_game,chosen_mode);
  return jsonb_build_object('status',case when ticket.player is null then 'idle' else 'waiting' end,
    'game',chosen_game,'mode',chosen_mode,'available',waiting);
end;
$$;

revoke all on function arcade_private.v7_guard_room_seat(), arcade_private.v8_guard_quick_play_progress(),
  arcade_private.v8_quick_play_candidates(uuid,text,text),
  public.arcade_v8_quick_play(text,text,text) from public,anon,authenticated;
grant execute on function public.arcade_v8_quick_play(text,text,text) to authenticated;

commit;
