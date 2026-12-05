begin;

create table if not exists arcade_private.v7_social_settings (
  player uuid primary key references public.arcade_profiles(id) on delete cascade,
  allow_requests boolean not null default true,
  show_status boolean not null default false,
  last_seen timestamptz,
  playing boolean not null default false
);
create table if not exists arcade_private.v7_blocks (
  blocker uuid references public.arcade_profiles(id) on delete cascade,
  blocked uuid references public.arcade_profiles(id) on delete cascade,
  reference uuid not null unique default gen_random_uuid(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
create table if not exists arcade_private.v7_social_rate (
  player uuid references public.arcade_profiles(id) on delete cascade,
  kind text not null,
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists v7_social_rate_player on arcade_private.v7_social_rate (player, kind, created_at);
create index if not exists v7_friendships_player_b on arcade_private.friendships (player_b);
create table if not exists arcade_private.v7_invite_rooms (
  lobby uuid primary key,
  expires_at timestamptz not null
);
create index if not exists v7_invite_rooms_expiry on arcade_private.v7_invite_rooms (expires_at);
create table if not exists arcade_private.v7_game_invites (
  reference uuid not null unique default gen_random_uuid(),
  lobby uuid not null,
  engine text not null check (engine in ('turn','live','webgl')),
  sender uuid not null references public.arcade_profiles(id) on delete cascade,
  recipient uuid not null references public.arcade_profiles(id) on delete cascade,
  expires_at timestamptz not null,
  primary key (lobby, recipient),
  check (sender <> recipient)
);
create index if not exists v7_game_invites_recipient on arcade_private.v7_game_invites (recipient, expires_at);
create index if not exists v7_game_invites_sender on arcade_private.v7_game_invites (sender, expires_at);

alter table arcade_private.v7_social_settings enable row level security;
alter table arcade_private.v7_blocks enable row level security;
alter table arcade_private.v7_social_rate enable row level security;
alter table arcade_private.v7_invite_rooms enable row level security;
alter table arcade_private.v7_game_invites enable row level security;
revoke all on arcade_private.v7_social_settings, arcade_private.v7_blocks, arcade_private.v7_social_rate,
  arcade_private.v7_invite_rooms, arcade_private.v7_game_invites from public, anon, authenticated;

create or replace function arcade_private.v7_lock_players(a uuid, b uuid)
returns void language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('arcade-social:' || least(a,b)::text, 0));
  if a <> b then
    perform pg_advisory_xact_lock(hashtextextended('arcade-social:' || greatest(a,b)::text, 0));
  end if;
end;
$$;

create or replace function arcade_private.v7_blocked(a uuid, b uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from arcade_private.v7_blocks
    where (blocker=a and blocked=b) or (blocker=b and blocked=a)
  );
$$;

create or replace function arcade_private.v7_social_limit(who uuid, event_kind text, daily_limit integer)
returns void language plpgsql set search_path = '' as $$
begin
  delete from arcade_private.v7_social_rate where player=who and kind=event_kind
    and created_at<clock_timestamp()-interval '24 hours';
  if (select count(*) from arcade_private.v7_social_rate where player=who and kind=event_kind)>=daily_limit
    or (select count(*) from arcade_private.v7_social_rate where player=who and kind=event_kind
      and created_at>clock_timestamp()-interval '1 minute')>=4 then
    raise exception 'Too many requests. Try again later.';
  end if;
  insert into arcade_private.v7_social_rate (player,kind) values (who,event_kind);
end;
$$;

-- The trigger protects both Stage 8's invite codes and Stage 9's exact-name requests.
create or replace function arcade_private.v7_guard_friend_request()
returns trigger language plpgsql set search_path = '' as $$
declare recipient uuid := case when new.requester=new.player_a then new.player_b else new.player_a end;
begin
  perform arcade_private.v7_lock_players(new.requester,recipient);
  if arcade_private.v7_blocked(new.requester,recipient)
    or exists (select 1 from arcade_private.v7_social_settings where player=recipient and not allow_requests)
    or exists (select 1 from public.arcade_profiles where id=recipient and banned_until>now()) then
    raise exception 'This player is unavailable for requests.';
  end if;
  if not exists (select 1 from arcade_private.friendships where player_a=new.player_a and player_b=new.player_b) then
    perform arcade_private.v7_social_limit(new.requester,'friend',20);
  end if;
  return new;
end;
$$;

drop trigger if exists v7_friend_request_guard on arcade_private.friendships;
create trigger v7_friend_request_guard before insert on arcade_private.friendships
for each row execute function arcade_private.v7_guard_friend_request();

-- Guard the actual seat assignment across all three engines, including direct game RPCs.
create or replace function arcade_private.v7_guard_room_seat()
returns trigger language plpgsql set search_path = '' as $$
declare new_guest uuid; old_guest uuid; host_player uuid;
begin
  if tg_table_name='arcade_webgl_rooms' then
    new_guest:=new.guest; old_guest:=old.guest; host_player:=new.host;
  else
    new_guest:=new.guest_id; old_guest:=old.guest_id; host_player:=new.host_id;
  end if;
  if new_guest is null or new_guest is not distinct from old_guest then return new; end if;
  perform arcade_private.v7_lock_players(host_player,new_guest);
  if arcade_private.v7_blocked(host_player,new_guest) then
    raise exception 'Room unavailable';
  end if;
  if new.visibility='friends' and not arcade_private.are_friends(host_player,new_guest) then
    raise exception 'Room unavailable';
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

drop trigger if exists v7_room_seat_guard on public.arcade_mp_rooms;
create trigger v7_room_seat_guard before update of guest_id on public.arcade_mp_rooms
for each row execute function arcade_private.v7_guard_room_seat();
drop trigger if exists v7_room_seat_guard on public.arcade_live_rooms;
create trigger v7_room_seat_guard before update of guest_id on public.arcade_live_rooms
for each row execute function arcade_private.v7_guard_room_seat();
drop trigger if exists v7_room_seat_guard on public.arcade_webgl_rooms;
create trigger v7_room_seat_guard before update of guest on public.arcade_webgl_rooms
for each row execute function arcade_private.v7_guard_room_seat();

create or replace function arcade_private.v7_pending_game_invites(who uuid)
returns table (reference uuid, lobby uuid, engine text, sender uuid, username text, game text, code text)
language sql stable set search_path = '' as $$
  select i.reference, i.lobby, i.engine, i.sender, p.username, r.game, r.code
    from arcade_private.v7_game_invites i
    join arcade_private.rooms r on r.lobby_id=i.lobby and r.engine=i.engine and r.host=i.sender
    join public.arcade_profiles p on p.id=i.sender
    where i.recipient=who and i.expires_at>now() and r.join_until>now()
      and r.phase='lobby' and r.guest is null and coalesce(p.banned_until<=now(),true)
      and arcade_private.are_friends(i.sender,who) and not arcade_private.v7_blocked(i.sender,who);
$$;

create or replace function public.arcade_v7_social(
  action text default 'list', username text default null, reference uuid default null,
  allow_requests boolean default null, show_status boolean default null, in_game boolean default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare who uuid := auth.uid(); other_player uuid; connection arcade_private.friendships;
begin
  perform arcade_private.require_username();
  if action='heartbeat' then
    insert into arcade_private.v7_social_settings as s (player,last_seen,playing)
      values (who,clock_timestamp(),coalesce(in_game,false)) on conflict (player) do update
      set last_seen=excluded.last_seen,playing=excluded.playing
      where s.last_seen is null or s.last_seen<clock_timestamp()-interval '5 seconds'
        or s.playing is distinct from excluded.playing;
    return jsonb_build_object('unread',
      (select count(*) from arcade_private.friendships f join public.arcade_profiles p on p.id=f.requester
       where who in (f.player_a,f.player_b) and f.requester<>who and not f.accepted
         and coalesce(p.banned_until<=now(),true))
      + (select count(*) from arcade_private.v7_pending_game_invites(who)));
  elsif action='settings' then
    if allow_requests is null or show_status is null then raise exception 'Choose both privacy preferences.'; end if;
    perform arcade_private.v7_lock_players(who,who);
    insert into arcade_private.v7_social_settings (player,allow_requests,show_status)
      values (who,$4,$5) on conflict (player) do update
      set allow_requests=excluded.allow_requests,show_status=excluded.show_status;
  elsif action='request' then
    select p.id into other_player from public.arcade_profiles p
      where lower(p.username collate "C")=lower(btrim($2) collate "C")
        and coalesce(p.banned_until<=now(),true);
    if other_player is null then raise exception 'This player is unavailable for requests.'; end if;
    if other_player=who then raise exception 'You cannot add yourself.'; end if;
    perform arcade_private.v7_lock_players(who,other_player);
    if exists (select 1 from arcade_private.friendships
      where player_a=least(who,other_player) and player_b=greatest(who,other_player)) then
      raise exception 'A friendship or request already exists.';
    end if;
    insert into arcade_private.friendships (player_a,player_b,requester)
      values (least(who,other_player),greatest(who,other_player),who);
  elsif action in ('accept','decline','cancel','remove','block') then
    select * into connection from arcade_private.friendships f
      where f.reference=$3 and who in (f.player_a,f.player_b);
    if not found then raise exception 'Friend request unavailable.'; end if;
    other_player := case when connection.player_a=who then connection.player_b else connection.player_a end;
    perform arcade_private.v7_lock_players(who,other_player);
    select * into connection from arcade_private.friendships f
      where f.reference=$3 and who in (f.player_a,f.player_b) for update;
    if not found then raise exception 'Friend request unavailable.'; end if;
    if action='block' then
      insert into arcade_private.v7_blocks (blocker,blocked) values (who,other_player) on conflict do nothing;
      delete from arcade_private.friendships f where f.reference=$3;
      delete from arcade_private.v7_game_invites i
        where (i.sender=who and i.recipient=other_player) or (i.recipient=who and i.sender=other_player);
    elsif action in ('accept','decline') and (connection.requester=who or connection.accepted) then
      raise exception 'Friend request unavailable.';
    elsif action='cancel' and (connection.requester<>who or connection.accepted) then
      raise exception 'Friend request unavailable.';
    elsif action='remove' and not connection.accepted then
      raise exception 'Friendship unavailable.';
    elsif action='accept' then
      if arcade_private.v7_blocked(who,other_player)
        or exists (select 1 from public.arcade_profiles where id=other_player and banned_until>now()) then
        raise exception 'Friend request unavailable.';
      end if;
      update arcade_private.friendships f set accepted=true where f.reference=$3;
    else
      delete from arcade_private.friendships f where f.reference=$3;
    end if;
  elsif action='unblock' then
    delete from arcade_private.v7_blocks b where b.blocker=who and b.reference=$3;
  elsif action is distinct from 'list' then
    raise exception 'Unknown friend action.';
  end if;

  return jsonb_build_object(
    'settings', coalesce((select jsonb_build_object('allowRequests',s.allow_requests,'showStatus',s.show_status)
      from arcade_private.v7_social_settings s where s.player=who), '{"allowRequests":true,"showStatus":false}'::jsonb),
    'friends',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',f.reference,'username',p.username,'icon',p.profile_icon,
      'state',case when f.accepted then 'accepted' when f.requester=who then 'sent' else 'received' end,
      'status',case when f.accepted and s.show_status then case
        when s.last_seen is null or s.last_seen<now()-interval '45 seconds' then 'offline'
        when s.playing then 'in-game' else 'online' end end
    ) order by lower(p.username)), '[]'::jsonb)
      from arcade_private.friendships f
      join public.arcade_profiles p on p.id=case when f.player_a=who then f.player_b else f.player_a end
      left join arcade_private.v7_social_settings s on s.player=p.id
      where who in (f.player_a,f.player_b) and coalesce(p.banned_until<=now(),true)
        and not arcade_private.v7_blocked(who,p.id)),
    'blocked',(select coalesce(jsonb_agg(jsonb_build_object('id',b.reference,'username',p.username) order by lower(p.username)), '[]'::jsonb)
      from arcade_private.v7_blocks b join public.arcade_profiles p on p.id=b.blocked where b.blocker=who),
    'invites',(select coalesce(jsonb_agg(jsonb_build_object('id',i.reference,'username',i.username,'engine',i.engine,'game',i.game)), '[]'::jsonb)
      from arcade_private.v7_pending_game_invites(who) i)
  );
end;
$$;

create or replace function public.arcade_v7_create_room(engine text, game_id text, visibility text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  perform arcade_private.require_username();
  result := public.arcade_lobby('create',engine,game_id,visibility);
  if visibility='invite' then
    delete from arcade_private.v7_invite_rooms where expires_at<clock_timestamp()
      and not exists (select 1 from arcade_private.rooms r where r.lobby_id=lobby);
    insert into arcade_private.v7_invite_rooms (lobby,expires_at)
      values ((result->>'id')::uuid,clock_timestamp()+interval '24 hours');
  end if;
  return result;
end;
$$;

create or replace function public.arcade_v7_game_invite(
  action text, reference uuid default null, engine text default null, lobby_id uuid default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid(); other_player uuid; r arcade_private.rooms;
  invite record; joined jsonb;
begin
  perform arcade_private.require_username();
  if action='send' then
    select * into r from arcade_private.rooms x where x.lobby_id=$4 and x.engine=$3 and x.host=who;
    if not found or r.phase<>'lobby' or r.guest is not null or r.join_until<=clock_timestamp() then
      raise exception 'Only the host can invite friends to an available room.';
    end if;
    select case when f.player_a=who then f.player_b else f.player_a end into other_player
      from arcade_private.friendships f where f.reference=$2 and f.accepted and who in (f.player_a,f.player_b);
    if other_player is null then raise exception 'Friend unavailable.'; end if;
    perform arcade_private.v7_lock_players(who,other_player);
    if not arcade_private.are_friends(who,other_player) or arcade_private.v7_blocked(who,other_player)
      or exists (select 1 from public.arcade_profiles where id=other_player and banned_until>now()) then
      raise exception 'Friend unavailable.';
    end if;
    if exists (select 1 from arcade_private.v7_game_invites
      where lobby=r.lobby_id and recipient=other_player and expires_at>clock_timestamp()) then
      raise exception 'Invitation already sent.';
    end if;
    perform arcade_private.v7_social_limit(who,'game',30);
    delete from arcade_private.v7_game_invites where sender=who and expires_at<=clock_timestamp();
    insert into arcade_private.v7_game_invites (lobby,engine,sender,recipient,expires_at)
      values (r.lobby_id,r.engine,who,other_player,least(r.expires_at,clock_timestamp()+interval '15 minutes'));
  elsif action='accept' then
    select * into invite from arcade_private.v7_pending_game_invites(who) i where i.reference=$2;
    if not found then raise exception 'Invitation unavailable.'; end if;
    joined := public.arcade_lobby('join',room_code=>invite.code);
    delete from arcade_private.v7_game_invites i where i.recipient=who and i.reference=$2;
    if not found then raise exception 'Invitation unavailable.'; end if;
    return joined;
  elsif action='decline' then
    delete from arcade_private.v7_game_invites i where i.recipient=who and i.reference=$2;
  else
    raise exception 'Unknown game invitation action.';
  end if;
  return jsonb_build_object('ok',true);
end;
$$;

revoke all on function arcade_private.v7_lock_players(uuid,uuid), arcade_private.v7_blocked(uuid,uuid),
  arcade_private.v7_social_limit(uuid,text,integer), arcade_private.v7_guard_friend_request(),
  arcade_private.v7_guard_room_seat(), arcade_private.v7_pending_game_invites(uuid) from public, anon, authenticated;
revoke all on function public.arcade_v7_social(text,text,uuid,boolean,boolean,boolean),
  public.arcade_v7_create_room(text,text,text), public.arcade_v7_game_invite(text,uuid,text,uuid) from public, anon, authenticated;
grant execute on function public.arcade_v7_social(text,text,uuid,boolean,boolean,boolean),
  public.arcade_v7_create_room(text,text,text), public.arcade_v7_game_invite(text,uuid,text,uuid) to authenticated;

commit;
