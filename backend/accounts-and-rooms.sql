-- Run in the Supabase SQL Editor after the existing Pocket Arcade room and profile setup.
-- Existing account IDs, scores, gifts, permissions, and rooms stay in their original tables.
begin;

do $$
begin
  if to_regprocedure('public.arcade_profile_v66()') is null
    or to_regprocedure('public.arcade_admin_player(uuid,text,text,integer)') is null
    or to_regprocedure('public.arcade_mp(text,text,text,integer,jsonb)') is null
    or to_regprocedure('public.arcade_live(text,text,text,jsonb)') is null
    or to_regprocedure('public.arcade_webgl_room(text,text,jsonb)') is null then
    raise exception 'Install the existing Pocket Arcade production profile, admin and room schema first';
  end if;
end;
$$;

create schema if not exists arcade_private;
revoke all on schema arcade_private from public, anon, authenticated;

alter table public.arcade_profiles
  add column if not exists owner boolean not null default false,
  add column if not exists username text check (username collate "C" ~ '^[A-Za-z0-9_]{3,20}$'),
  add column if not exists profile_icon text not null default 'gamepad'
    check (profile_icon in ('gamepad','rocket','ghost','cat','star','gem')),
  add column if not exists equipped_title text
    check (equipped_title in ('captain','champion','rider','space'));

create unique index if not exists arcade_profiles_username_ci
  on public.arcade_profiles (lower(username collate "C")) where username is not null;

create table if not exists arcade_private.friend_invites (
  code text primary key default replace(gen_random_uuid()::text, '-', ''),
  inviter uuid not null unique references public.arcade_profiles(id) on delete cascade,
  expires_at timestamptz not null default now() + interval '24 hours'
);

create table if not exists arcade_private.friendships (
  player_a uuid not null references public.arcade_profiles(id) on delete cascade,
  player_b uuid not null references public.arcade_profiles(id) on delete cascade,
  requester uuid not null,
  accepted boolean not null default false,
  reference uuid not null unique default gen_random_uuid(),
  primary key (player_a, player_b),
  check (player_a < player_b and requester in (player_a, player_b))
);
create index if not exists arcade_friendships_player_b on arcade_private.friendships(player_b);
alter table arcade_private.friend_invites enable row level security;
alter table arcade_private.friendships enable row level security;

alter table public.arcade_mp_rooms
  add column if not exists lobby_id uuid unique not null default gen_random_uuid(),
  add column if not exists visibility text not null default 'invite' check (visibility in ('friends','invite')),
  add column if not exists started boolean not null default true,
  add column if not exists host_ready boolean not null default false,
  add column if not exists guest_ready boolean not null default false;

alter table public.arcade_live_rooms
  add column if not exists lobby_id uuid unique not null default gen_random_uuid(),
  add column if not exists visibility text not null default 'invite' check (visibility in ('friends','invite')),
  add column if not exists started boolean not null default true,
  add column if not exists host_ready boolean not null default false,
  add column if not exists guest_ready boolean not null default false;

alter table public.arcade_webgl_rooms
  add column if not exists lobby_id uuid unique not null default gen_random_uuid(),
  add column if not exists visibility text not null default 'invite' check (visibility in ('friends','invite')),
  add column if not exists managed boolean not null default false;

revoke all on public.arcade_profiles, public.arcade_gifts, public.arcade_ranks, public.arcade_admin_log,
  public.arcade_mp_rooms, public.arcade_live_rooms, public.arcade_webgl_rooms from public, anon, authenticated;

create or replace function arcade_private.are_friends(a uuid, b uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from arcade_private.friendships f
    where f.player_a = least(a,b) and f.player_b = greatest(a,b) and f.accepted
  )
$$;

create or replace function arcade_private.player_name(player uuid)
returns text language sql stable set search_path = '' as $$
  select coalesce((select p.username from public.arcade_profiles p where p.id = player), 'Unnamed player')
$$;

create or replace function arcade_private.require_username()
returns void language plpgsql set search_path = '' as $$
begin
  perform public.arcade_assert_active();
  if not exists (select 1 from public.arcade_profiles p where p.id = auth.uid() and p.username is not null) then
    raise exception 'Choose a username in Online first.';
  end if;
end;
$$;

create or replace function public.arcade_profile_save(player_name text, icon text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare clean text := btrim(player_name);
begin
  perform public.arcade_assert_active();
  if clean is null or clean collate "C" !~ '^[A-Za-z0-9_]{3,20}$' then
    raise exception 'Use 3–20 letters, numbers or underscores.';
  end if;
  if icon is null or icon not in ('gamepad','rocket','ghost','cat','star','gem') then
    raise exception 'Choose a profile icon.';
  end if;
  insert into public.arcade_profiles (id, username, profile_icon)
    values (auth.uid(), clean, icon)
    on conflict (id) do update set username = excluded.username, profile_icon = excluded.profile_icon;
  return public.arcade_profile();
exception when unique_violation then
  raise exception 'That username is already taken.' using errcode = '23505';
end;
$$;

-- Titles come from the existing device-local cosmetic locker.
create or replace function public.arcade_profile_title(title_id text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.arcade_assert_active();
  if title_id is not null and title_id not in ('captain','champion','rider','space') then
    raise exception 'Unknown title.';
  end if;
  update public.arcade_profiles set equipped_title = title_id where id = auth.uid();
end;
$$;

create or replace function arcade_private.admin_target(player_name text)
returns uuid language plpgsql set search_path = '' as $$
declare target uuid;
begin
  perform public.arcade_assert_active();
  if not exists (select 1 from public.arcade_profiles where id = auth.uid() and admin) then
    raise exception 'Admin access required';
  end if;
  select p.code into target from public.arcade_profiles p
    where p.username is not null and lower(p.username collate "C") = lower(btrim(player_name) collate "C")
    for no key update;
  if target is null then raise exception 'Username not found.'; end if;
  return target;
end;
$$;

create or replace function public.arcade_admin_by_name(player_name text, command text, reason text default '', days integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare target uuid := arcade_private.admin_target(player_name);
begin
  return public.arcade_admin_player(target, command, reason, days)
    || jsonb_build_object('username', (select p.username from public.arcade_profiles p where p.code = target));
end;
$$;

create or replace function public.arcade_gift_by_name(player_name text, gift_kind text, gift_amount integer, gift_item text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare target uuid := arcade_private.admin_target(player_name);
begin
  if gift_kind = 'pirate_token' then
    if gift_amount is not null or gift_item is not null then raise exception 'Invalid Pirate Token gift'; end if;
    return public.arcade_admin_player(target, 'give', '', null);
  end if;
  return public.arcade_send_gift(target, gift_kind, gift_amount, gift_item);
end;
$$;

create or replace function public.arcade_friends(action text default 'list', invite_code text default null, friend_ref uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  inviter_id uuid;
  new_code text;
  result jsonb;
begin
  perform arcade_private.require_username();
  if action = 'invite' then
    insert into arcade_private.friend_invites (inviter) values (who)
      on conflict (inviter) do update set code = excluded.code, expires_at = excluded.expires_at
      returning code into new_code;
    return jsonb_build_object('code', new_code);
  elsif action = 'redeem' then
    if invite_code is null or invite_code !~ '^[0-9a-f]{32}$' then raise exception 'Enter a valid friend invite code.'; end if;
    delete from arcade_private.friend_invites i
      using public.arcade_profiles p
      where i.code = invite_code and i.inviter = p.id and i.inviter <> who
        and i.expires_at > now() and coalesce(p.banned_until <= now(), true)
      returning i.inviter into inviter_id;
    if inviter_id is null then raise exception 'Friend invite unavailable.'; end if;
    insert into arcade_private.friendships (player_a, player_b, requester)
      values (least(who, inviter_id), greatest(who, inviter_id), who)
      on conflict (player_a, player_b) do nothing;
  elsif action = 'accept' then
    update arcade_private.friendships f set accepted = true
    where f.reference = friend_ref and who in (f.player_a, f.player_b) and f.requester <> who;
    if not found then raise exception 'Friend request unavailable.'; end if;
  elsif action = 'remove' then
    delete from arcade_private.friendships f where f.reference = friend_ref and who in (f.player_a, f.player_b);
  elsif action is distinct from 'list' then
    raise exception 'Unknown friend action.';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', f.reference, 'username', p.username, 'icon', p.profile_icon,
    'state', case when f.accepted then 'accepted' when f.requester = who then 'sent' else 'received' end
  ) order by lower(p.username)), '[]'::jsonb) into result
  from arcade_private.friendships f
  join public.arcade_profiles p on p.id = case when f.player_a = who then f.player_b else f.player_a end
  where who in (f.player_a, f.player_b) and coalesce(p.banned_until <= now(), true);
  return result;
end;
$$;

-- Keep the original RPC signatures so existing clients and stored rooms still work.
CREATE OR REPLACE FUNCTION public.arcade_profile()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.arcade_profiles;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 insert into public.arcade_profiles(id) values(auth.uid()) on conflict(id) do nothing;
 select * into p from public.arcade_profiles where id=auth.uid();
 return jsonb_build_object('code',p.code,'admin',p.admin,'owner',p.owner,
   'username',p.username,'icon',p.profile_icon,'title',p.equipped_title,'pirate_token',p.pirate_token,'token_blacklisted',p.token_blacklisted,'banned',coalesce(p.banned_until>now(),false),'ban_reason',p.ban_reason);
end;$function$
;

create or replace function public.arcade_profile_v66()
returns jsonb language sql security definer set search_path = '' as $$
  select public.arcade_profile()
$$;

CREATE OR REPLACE FUNCTION public.arcade_rank_publish(game_id text, period text, week_start date, value integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare current_week date := date_trunc('week',now() at time zone 'UTC')::date;
        bucket date; lower_better boolean; uid uuid := auth.uid();
begin
  perform arcade_private.require_username();
  if game_id is null or game_id not in ('moto','hoops','pirate','minigolf','dino','brickbreaker','pirateCollection','raredive','geoguess','higherlower','driftmasters','mtbrider','cubejump','chess','pirate-practice','snake','tetris','flappy','pong','g2048','memory','maze','parkingmaster','checkers','buildbattle') then raise exception 'Unknown game'; end if;
  if period is null or period not in ('weekly','all') then raise exception 'Unknown period'; end if;
  if period='weekly' and week_start is distinct from current_week then raise exception 'Week changed. Refresh the scoreboard.'; end if;
  bucket := case when period='weekly' then current_week else date '1970-01-01' end;
  lower_better := game_id in ('memory','minigolf','maze');
  if value is null or value not between 0 and 1000000000 or (lower_better and value=0) then raise exception 'Invalid score'; end if;
  if (game_id='cubejump' and value>100) or (game_id='mtbrider' and value>1000) or (game_id='geoguess' and value>10) or (game_id='pirateCollection' and value>2) or (game_id='pirate-practice' and value>22) then raise exception 'Score exceeds game limit'; end if;
  insert into public.arcade_ranks as existing(player_id,game,period_start,score) values(uid,game_id,bucket,value)
  on conflict(player_id,game,period_start) do update set score=excluded.score,updated_at=now()
  where (lower_better and excluded.score<existing.score) or (not lower_better and excluded.score>existing.score);
  return jsonb_build_object('ok',true);
end;$function$
;

create or replace function public.arcade_rank_list(game_id text, period text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare bucket date; lower_better boolean; who uuid := auth.uid();
begin
  perform public.arcade_assert_active();
  if period is null or period not in ('weekly','all') then raise exception 'Unknown period'; end if;
  bucket := case when period='weekly' then date_trunc('week',now() at time zone 'UTC')::date else date '1970-01-01' end;
  lower_better := game_id in ('memory','minigolf','maze');
  return (
    with ranked as (
      select r.player_id, coalesce(p.username,'Unnamed player') as username, p.profile_icon, p.equipped_title, r.score,
        row_number() over (order by case when lower_better then r.score else -r.score end, r.updated_at, r.player_id) as position
      from public.arcade_ranks r join public.arcade_profiles p on p.id=r.player_id
      where r.game=game_id and r.period_start=bucket and coalesce(p.banned_until<=now(),true)
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'username',q.username,'alias',q.username,'icon',q.profile_icon,'title',q.equipped_title,
      'score',q.score,'rank',q.position,'mine',q.player_id=who
    ) order by q.position),'[]'::jsonb)
    from ranked q where q.position<=50 or q.player_id=who
  );
end;
$$;

CREATE OR REPLACE FUNCTION public.arcade_mp(action text, room_code text DEFAULT NULL::text, game_id text DEFAULT NULL::text, expected_version integer DEFAULT NULL::integer, move_data jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 uid uuid := auth.uid(); r public.arcade_mp_rooms%rowtype; n integer; seat integer;
 release_ms integer; pts integer; raw_score integer; max_score integer; target integer; f integer; t integer; promo text;
begin
 perform public.arcade_assert_active();
 if uid is null or not exists(select 1 from public.arcade_profiles where id=uid) then
   raise exception 'Create your online profile first.';
 end if;
 if action='create' then
   if game_id is null or game_id not in ('chess','shootout','moto','mtbrider','driftmasters','brickbreaker','cubejump','minigolf','raredive','geoguess','higherlower','dino','maze','snake','tetris','flappy','pong','g2048','memory') then raise exception 'Unknown game'; end if;
   -- Serialize creation per account and cap open rooms.
   perform pg_advisory_xact_lock(hashtextextended(uid::text,82371));
   delete from public.arcade_mp_rooms where host_id=uid and expires_at<now();
   if exists(select 1 from public.arcade_mp_rooms where host_id=uid and created_at>now()-interval '5 seconds') then raise exception 'Please wait a few seconds before creating another room.'; end if;
   if (select count(*) from public.arcade_mp_rooms where host_id=uid and not closed and expires_at>now())>=3 then raise exception 'Close an existing room first (maximum 3).'; end if;
   insert into public.arcade_mp_rooms(game,host_id) values(game_id,uid) returning * into r;
 else
   if room_code is null or room_code !~ '^[0-9a-f]{20}$' then raise exception 'Invalid room code'; end if;
   if action='get' then
     select * into r from public.arcade_mp_rooms where code=room_code;
   else
     select * into r from public.arcade_mp_rooms where code=room_code for update;
   end if;
   if not found or r.expires_at<=now() then raise exception 'Room unavailable or expired'; end if;
   if action='join' then
     if r.closed then raise exception 'Room unavailable'; end if;
     if r.host_id<>uid and r.guest_id is distinct from uid then
       if r.guest_id is not null or (r.visibility='friends' and not arcade_private.are_friends(uid,r.host_id))
         or exists(select 1 from public.arcade_profiles p where p.id=r.host_id and p.banned_until>now())
         then raise exception 'Room unavailable'; end if;
       update public.arcade_mp_rooms set guest_id=uid where code=r.code returning * into r;
     end if;
   elsif r.host_id<>uid and r.guest_id is distinct from uid then raise exception 'Room unavailable';
   elsif action='leave' then
     if not r.started and r.guest_id=uid and not r.closed then
       update public.arcade_mp_rooms set guest_id=null,guest_ready=false where code=r.code returning * into r;
     else
       update public.arcade_mp_rooms set closed=true where code=r.code returning * into r;
     end if;
   elsif action='move' then
     if r.closed or r.guest_id is null or not r.started then raise exception 'Match is not active'; end if;
     n:=jsonb_array_length(r.moves); seat:=case when uid=r.host_id then 0 else 1 end;
     if expected_version is distinct from n then raise exception 'Board changed. Refresh and retry.'; end if;
     if mod(n,2)<>seat then raise exception 'Not your turn'; end if;
     if move_data is null or jsonb_typeof(move_data)<>'object' or length(move_data::text)>200 then raise exception 'Invalid move'; end if;
     if r.game='chess' then
       if n>=600 then raise exception 'Move limit reached'; end if;
       if coalesce(move_data->>'from','') !~ '^[0-9]{1,3}$' or coalesce(move_data->>'to','') !~ '^[0-9]{1,3}$' then raise exception 'Invalid square'; end if;
       f:=(move_data->>'from')::integer; t:=(move_data->>'to')::integer; promo:=coalesce(move_data->>'promotion','');
       if f>119 or t>119 or (f&136)<>0 or (t&136)<>0 or f=t or promo not in ('','q','r','b','n') then raise exception 'Invalid chess move'; end if;
       -- Full chess legality is checked by both clients during replay, not this RPC.
       move_data:=jsonb_build_object('from',f,'to',t,'promotion',promo);
     elsif r.game='shootout' then
       if n>=10 then raise exception 'Match complete'; end if;
       if coalesce(move_data->>'ms','') !~ '^[0-9]{1,4}$' then raise exception 'Invalid release'; end if;
       release_ms:=(move_data->>'ms')::integer;
       if release_ms<0 or release_ms>1500 then raise exception 'Invalid release'; end if;
       target:=650+((n/2)*65);
       pts:=case when abs(release_ms-target)<=45 then 3 when abs(release_ms-target)<=110 then 2 else 0 end;
       move_data:=jsonb_build_object('ms',release_ms,'points',pts);
     else
       if n>=2 then raise exception 'Challenge complete'; end if;
       if coalesce(move_data->>'score','') !~ '^[0-9]{1,7}$' then raise exception 'Invalid score'; end if;
       raw_score:=(move_data->>'score')::integer;
       max_score:=case r.game when 'moto' then 1000000 when 'mtbrider' then 1000 when 'driftmasters' then 1000000 when 'brickbreaker' then 1000000 when 'cubejump' then 100 when 'minigolf' then 10000 when 'raredive' then 10000 when 'geoguess' then 1000 when 'higherlower' then 10000 when 'dino' then 1000000 when 'maze' then 10000 when 'snake' then 1000 when 'tetris' then 1000000 when 'flappy' then 10000 when 'pong' then 1000 when 'g2048' then 1000000 when 'memory' then 10000 else 0 end;
       if raw_score>max_score then raise exception 'Score out of range'; end if;
       pts:=case when r.game in ('minigolf','maze','memory') and raw_score>0 then 100000-raw_score else raw_score end;
       move_data:=jsonb_build_object('score',raw_score,'points',pts);
     end if;
     update public.arcade_mp_rooms set moves=moves||jsonb_build_array(move_data) where code=r.code returning * into r;
   elsif action<>'get' then raise exception 'Unknown action';
   end if;
 end if;
 return jsonb_build_object('code',r.code,'game',r.game,'seat',case when uid=r.host_id then 0 else 1 end,'joined',r.guest_id is not null,'closed',r.closed,'moves',r.moves,'expires',r.expires_at,'started',r.started,
   'players',jsonb_build_array(arcade_private.player_name(r.host_id),case when r.guest_id is not null then arcade_private.player_name(r.guest_id) end));
end; $function$
;

CREATE OR REPLACE FUNCTION public.arcade_live(action text, room_code text DEFAULT NULL::text, game_id text DEFAULT NULL::text, payload jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); r public.arcade_live_rooms%rowtype; h boolean;
begin
 perform public.arcade_assert_active();
 if u is null or not exists(select 1 from public.arcade_profiles where id=u) then raise exception 'Create your online profile first'; end if;
 if action='create' then
  if game_id is null or game_id not in ('hoops','pong','drift','mtb','golf','tetris','checkers','build') then raise exception 'Unknown game'; end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text,992031));
  delete from public.arcade_live_rooms where host_id=u and expires_at<now();
  if exists(select 1 from public.arcade_live_rooms where host_id=u and created_at>now()-interval '5 seconds') then raise exception 'Wait five seconds before creating another room'; end if;
  if (select count(*) from public.arcade_live_rooms where host_id=u and not closed and expires_at>now())>=3 then raise exception 'Close an existing room first'; end if;
  insert into public.arcade_live_rooms(game,host_id) values(game_id,u) returning * into r;
 else
  if room_code is null or room_code !~ '^[0-9a-f]{20}$' then raise exception 'Invalid code'; end if;
  select * into r from public.arcade_live_rooms where code=room_code for update;
  if not found or r.expires_at<=now() then raise exception 'Room unavailable or expired'; end if;
  if action='join' then
   if r.closed then raise exception 'Room unavailable'; end if;
   if u<>r.host_id and r.guest_id is distinct from u then
    if r.guest_id is not null or (r.visibility='friends' and not arcade_private.are_friends(u,r.host_id))
      or exists(select 1 from public.arcade_profiles p where p.id=r.host_id and p.banned_until>now())
      then raise exception 'Room unavailable'; end if;
    update public.arcade_live_rooms set guest_id=u,guest_seen=now() where code=r.code returning * into r;
   end if;
  elsif u<>r.host_id and r.guest_id is distinct from u then raise exception 'Room unavailable';
  elsif action='leave' then
   if not r.started and r.guest_id=u and not r.closed then
    update public.arcade_live_rooms set guest_id=null,guest_ready=false,guest_seen=null where code=r.code returning * into r;
   else
    update public.arcade_live_rooms set closed=true where code=r.code returning * into r;
   end if;
  elsif action='sync' then
   if not r.started then raise exception 'The host has not started this room'; end if;
   if not r.closed then
    h:=u=r.host_id;
    if payload is null or jsonb_typeof(payload)<>'object' or length(payload::text)>24000 then raise exception 'Invalid payload'; end if;
    if h then
     if r.host_seen>clock_timestamp()-interval '180 milliseconds' then raise exception 'Sync too fast'; end if;
     update public.arcade_live_rooms set snapshot=case when r.guest_id is not null then payload else r.snapshot end,host_seen=clock_timestamp() where code=r.code returning * into r;
    else
     if length(payload::text)>1500 then raise exception 'Input too large'; end if;
     if r.guest_seen>clock_timestamp()-interval '180 milliseconds' then raise exception 'Sync too fast'; end if;
     update public.arcade_live_rooms set guest_input=payload,guest_seen=clock_timestamp() where code=r.code returning * into r;
    end if;
   end if;
  elsif action<>'get' then raise exception 'Unknown action'; end if;
 end if;
 return jsonb_build_object('code',r.code,'game',r.game,'seat',case when u=r.host_id then 0 else 1 end,'joined',r.guest_id is not null,'closed',r.closed,'snapshot',r.snapshot,'input',case when u=r.host_id then r.guest_input else '{}'::jsonb end,'guestAge',extract(epoch from clock_timestamp()-r.guest_seen),'hostAge',extract(epoch from clock_timestamp()-r.host_seen),'started',r.started,
   'players',jsonb_build_array(arcade_private.player_name(r.host_id),case when r.guest_id is not null then arcade_private.player_name(r.guest_id) end));
end; $function$
;

CREATE OR REPLACE FUNCTION public.arcade_webgl_room(action text, room_code text DEFAULT NULL::text, payload jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  perform public.arcade_assert_active();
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
    if action = 'join' and r.phase = 'closed' then raise exception 'Room unavailable'; end if;
    if r.host = who then seat := 0;
    elsif r.guest = who then seat := 1;
    elsif action = 'join' and r.phase = 'lobby' and r.guest is null
          and r.host_seen >= ts - interval '2 minutes'
          and (r.visibility = 'invite' or arcade_private.are_friends(who,r.host))
          and not exists(select 1 from public.arcade_profiles p where p.id=r.host and p.banned_until>now()) then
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
        if r.managed and r.phase = 'lobby' and seat = 1 then
          r.guest := null;
          r.guest_seen := null;
          r.guest_ready := false;
        else
          r.phase := 'closed';
        end if;
        r.guest_input := null;
      elsif action in ('ready', 'join') then
        if action = 'ready' and r.phase in ('lobby', 'result') then
          if jsonb_typeof(payload -> 'ready') is distinct from 'boolean' then raise exception 'Invalid ready status'; end if;
          if seat = 0 then r.host_ready := (payload ->> 'ready')::boolean;
          else r.guest_ready := (payload ->> 'ready')::boolean;
          end if;
        end if;
        if (r.phase = 'result' or (r.phase = 'lobby' and not r.managed)) and r.host_ready and r.guest_ready and r.guest is not null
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
        if (r.phase = 'result' or (r.phase = 'lobby' and not r.managed)) and r.host_ready and r.guest_ready and r.guest is not null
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
      jsonb_build_object('name', arcade_private.player_name(r.host), 'ready', r.host_ready),
      case when r.guest is not null then jsonb_build_object(
        'name', arcade_private.player_name(r.guest), 'ready', r.guest_ready) end
    ),
    'input', case when seat = 0 and since_peer < 5 then r.guest_input end,
    'frame', case when r.frame_rev <> seen_frame and not (seat = 0 and action = 'sync' and payload ? 'frame') then r.frame end,
    'world', case when r.world_rev <> seen_world and not (seat = 0 and action = 'sync' and payload ? 'world') then r.world end
  ));
end;
$function$
;

create or replace view arcade_private.rooms as
  select 'turn'::text as engine, r.lobby_id, r.code, r.game, r.host_id as host, r.guest_id as guest,
    r.visibility, r.host_ready, r.guest_ready, r.started, r.expires_at, r.expires_at as join_until, r.created_at,
    case when r.closed then 'closed'
      when (r.game='shootout' and jsonb_array_length(r.moves)>=10)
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

create or replace function public.arcade_room_list()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare who uuid := auth.uid();
begin
  perform arcade_private.require_username();
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',r.lobby_id,'engine',r.engine,'game',r.game,'username',r.username,'icon',r.profile_icon,
      'visibility',r.visibility,'phase',r.phase,'count',case when r.guest is null then 1 else 2 end,
      'member',r.member,
      'joinable',r.member or (r.phase='lobby' and r.guest is null and r.join_until>now())
    ) order by r.member desc,r.created_at desc),'[]'::jsonb)
    from (
      select r.*, h.username, h.profile_icon, (who=r.host or who is not distinct from r.guest) as member
      from arcade_private.rooms r join public.arcade_profiles h on h.id=r.host
      where r.expires_at>now() and r.phase<>'closed' and coalesce(h.banned_until<=now(),true)
        and (who=r.host or who=r.guest or (
          r.visibility='friends' and r.join_until>now() and arcade_private.are_friends(who,r.host)
        ))
      order by member desc,r.created_at desc limit 60
    ) r
  );
end;
$$;

create or replace function public.arcade_lobby(
  action text, engine text default null, game_id text default null, visibility text default null,
  lobby_id uuid default null, room_code text default null, ready boolean default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  room_engine text := engine;
  room_id uuid := lobby_id;
  code_value text;
  r arcade_private.rooms%rowtype;
  is_host boolean;
  is_member boolean;
begin
  perform arcade_private.require_username();

  if action = 'create' then
    if visibility is null or visibility not in ('friends','invite') then raise exception 'Choose room access.'; end if;
    case room_engine
      when 'turn' then
        code_value := public.arcade_mp('create', game_id => game_id)->>'code';
        update public.arcade_mp_rooms set visibility=$4, started=false where code=code_value returning arcade_mp_rooms.lobby_id into room_id;
      when 'live' then
        code_value := public.arcade_live('create', game_id => game_id)->>'code';
        update public.arcade_live_rooms set visibility=$4, started=false where code=code_value returning arcade_live_rooms.lobby_id into room_id;
      when 'webgl' then
        if game_id is distinct from 'buildbattle' then raise exception 'Unknown game'; end if;
        code_value := public.arcade_webgl_room('create')->>'code';
        update public.arcade_webgl_rooms set visibility=$4, managed=true where code=code_value returning arcade_webgl_rooms.lobby_id into room_id;
      else raise exception 'Unknown game';
    end case;
  elsif action = 'join' and room_code is not null then
    if room_id is not null or room_code !~ '^[0-9a-f]{20}$' then raise exception 'Enter a 20-character room code.'; end if;
    select x.engine,x.lobby_id into room_engine,room_id from arcade_private.rooms x where x.code=room_code;
  end if;

  -- Lock the same underlying row used by the game RPCs before checking a seat or changing the lobby.
  case room_engine
    when 'turn' then perform 1 from public.arcade_mp_rooms t where t.lobby_id=room_id for update;
    when 'live' then perform 1 from public.arcade_live_rooms t where t.lobby_id=room_id for update;
    when 'webgl' then perform 1 from public.arcade_webgl_rooms t where t.lobby_id=room_id for update;
    else raise exception 'Room unavailable';
  end case;
  if not found then raise exception 'Room unavailable'; end if;

  select * into r from arcade_private.rooms x where x.engine=room_engine and x.lobby_id=room_id;
  if r.expires_at<=clock_timestamp() then raise exception 'Room unavailable or expired'; end if;
  is_host := r.host=who;
  is_member := is_host or r.guest is not distinct from who;

  if action='join' then
    if r.phase='closed' then raise exception 'Room unavailable'; end if;
    if not is_member then
      if r.phase<>'lobby' or r.guest is not null or r.join_until<=clock_timestamp()
        or exists (select 1 from public.arcade_profiles p where p.id=r.host and p.banned_until>now())
        or (r.visibility='friends' and not arcade_private.are_friends(who,r.host))
        or (r.visibility='invite' and room_code is null) then raise exception 'Room unavailable'; end if;
      case room_engine
        when 'turn' then perform public.arcade_mp('join',r.code);
        when 'live' then perform public.arcade_live('join',r.code);
        when 'webgl' then perform public.arcade_webgl_room('join',r.code);
      end case;
    end if;
  elsif not is_member then raise exception 'Room unavailable';
  elsif action='ready' or action='start' then
    if r.phase<>'lobby' or r.started then raise exception 'This lobby has already started or closed.'; end if;
    if action='start' then
      if not is_host then raise exception 'Only the host can start the match.'; end if;
      if r.guest is null or not (r.host_ready and r.guest_ready) then raise exception 'Both players must be ready.'; end if;
      if exists (select 1 from public.arcade_profiles p where p.id=r.guest and p.banned_until>now()) then
        raise exception 'The other player is unavailable.';
      end if;
    elsif ready is null then raise exception 'Invalid ready status.';
    end if;

    case room_engine
      when 'turn' then update public.arcade_mp_rooms set
        started=action='start', host_ready=case when is_host and action='ready' then ready else r.host_ready end,
        guest_ready=case when not is_host and action='ready' then ready else r.guest_ready end where code=r.code;
      when 'live' then update public.arcade_live_rooms set
        started=action='start', host_ready=case when is_host and action='ready' then ready else r.host_ready end,
        guest_ready=case when not is_host and action='ready' then ready else r.guest_ready end where code=r.code;
      when 'webgl' then
        if action='start' then
          update public.arcade_webgl_rooms w set phase='playing', round=w.round+1,
            frame=null, world=null, guest_input=null, ack=0, frame_rev=w.frame_rev+1, world_rev=w.world_rev+1
          where w.code=r.code;
        else
          update public.arcade_webgl_rooms set
            host_ready=case when is_host then ready else r.host_ready end,
            guest_ready=case when not is_host then ready else r.guest_ready end where code=r.code;
        end if;
    end case;
  elsif action='leave' then
    case room_engine
      when 'turn' then perform public.arcade_mp('leave',r.code);
      when 'live' then perform public.arcade_live('leave',r.code);
      when 'webgl' then perform public.arcade_webgl_room('leave',r.code);
    end case;
    if not is_host then return '{}'::jsonb; end if;
  elsif action not in ('create','get') or action is null then raise exception 'Unknown lobby action.';
  end if;

  if room_engine='webgl' and r.phase='lobby' and action in ('get','ready','join') then
    if is_host then update public.arcade_webgl_rooms set host_seen=clock_timestamp() where code=r.code;
    else update public.arcade_webgl_rooms set guest_seen=clock_timestamp() where code=r.code;
    end if;
  end if;

  select * into r from arcade_private.rooms x where x.engine=room_engine and x.lobby_id=room_id;
  return jsonb_build_object(
    'id',r.lobby_id,'code',r.code,'engine',r.engine,'game',r.game,'visibility',r.visibility,'phase',r.phase,
    'started',r.started,'seat',case when is_host then 0 else 1 end,'players',jsonb_build_array(
      jsonb_build_object('name',arcade_private.player_name(r.host),'ready',r.host_ready),
      case when r.guest is not null then jsonb_build_object('name',arcade_private.player_name(r.guest),'ready',r.guest_ready) end
    )
  );
end;
$$;

revoke all on all functions in schema arcade_private from public, anon, authenticated;
revoke all on function public.arcade_profile_save(text,text), public.arcade_profile_title(text),
  public.arcade_admin_by_name(text,text,text,integer), public.arcade_gift_by_name(text,text,integer,text),
  public.arcade_friends(text,text,uuid), public.arcade_room_list(), public.arcade_lobby(text,text,text,text,uuid,text,boolean)
  from public, anon, authenticated;
grant execute on function public.arcade_profile_save(text,text), public.arcade_profile_title(text),
  public.arcade_admin_by_name(text,text,text,integer), public.arcade_gift_by_name(text,text,integer,text),
  public.arcade_friends(text,text,uuid), public.arcade_room_list(), public.arcade_lobby(text,text,text,text,uuid,text,boolean)
  to authenticated;

notify pgrst, 'reload schema';
commit;
