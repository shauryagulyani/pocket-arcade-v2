begin;

create table arcade_private.v83_mtb_rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default left(replace(gen_random_uuid()::text,'-',''),12),
  host uuid references public.arcade_profiles(id) on delete set null,
  track text not null check (track in ('pinewood','redstone','adelaide','frozen','gravity','midnight')),
  visibility text not null check (visibility in ('public','private')),
  round integer not null default 1,
  start_at timestamptz,
  expires_at timestamptz not null default clock_timestamp()+interval '45 minutes'
);
create index v83_mtb_queue on arcade_private.v83_mtb_rooms(track,expires_at)
  where visibility='public' and start_at is null;

create table arcade_private.v83_mtb_members (
  room uuid not null references arcade_private.v83_mtb_rooms(id) on delete cascade,
  player uuid not null references public.arcade_profiles(id) on delete cascade,
  bike text not null check (bike in ('hardtail','trail','sprint','enduro','downhill')),
  ready boolean not null default false,
  left_room boolean not null default false,
  seat_key uuid not null default gen_random_uuid(),
  joined_at timestamptz not null default clock_timestamp(),
  seen_at timestamptz not null default clock_timestamp(),
  pose smallint[],
  pose_at timestamptz,
  primary key (room,player)
);
create index v83_mtb_member_player on arcade_private.v83_mtb_members(player,seen_at desc) where not left_room;

create table arcade_private.v83_mtb_invites (
  room uuid not null references arcade_private.v83_mtb_rooms(id) on delete cascade,
  sender uuid not null references public.arcade_profiles(id) on delete cascade,
  recipient uuid not null references public.arcade_profiles(id) on delete cascade,
  primary key (room,recipient)
);
create index v83_mtb_invite_recipient on arcade_private.v83_mtb_invites(recipient);

create table arcade_private.v83_mtb_results (
  ticket uuid primary key default gen_random_uuid(),
  room uuid not null references arcade_private.v83_mtb_rooms(id) on delete cascade,
  round integer not null,
  player uuid not null references public.arcade_profiles(id) on delete cascade,
  track text not null,
  bike text not null,
  start_at timestamptz not null,
  lease uuid,
  lease_until timestamptz,
  finished_at timestamptz,
  score integer check (score between 26000 and 255000),
  unique (room,round,player)
);
create index v83_mtb_finished_player on arcade_private.v83_mtb_results(player,finished_at) where score is not null;
alter table arcade_private.v83_mtb_rooms enable row level security;
alter table arcade_private.v83_mtb_members enable row level security;
alter table arcade_private.v83_mtb_invites enable row level security;
alter table arcade_private.v83_mtb_results enable row level security;
revoke all on arcade_private.v83_mtb_rooms,arcade_private.v83_mtb_members,
  arcade_private.v83_mtb_invites,arcade_private.v83_mtb_results from public,anon,authenticated;

-- A user's room and ticket are derived from their authenticated identity.
create function public.arcade_v83_mtb_live(
  action text, reference uuid default null, course text default null, bike_id text default null,
  room_code text default null, packet smallint[] default null, friend_ref uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  who uuid := auth.uid();
  stamp timestamptz := clock_timestamp();
  race arcade_private.v83_mtb_rooms;
  member arcade_private.v83_mtb_members;
  target uuid;
  party_id uuid;
  availability text;
  live_riders integer;
begin
  perform arcade_private.require_username();
  if action in ('resume','create','queue','join','accept','ready') and
    (bike_id is null or bike_id not in ('hardtail','trail','sprint','enduro','downhill')) then
    raise exception 'Choose a bike.';
  end if;
  if action in ('create','queue') and
    (course is null or course not in ('pinewood','redstone','adelaide','frozen','gravity','midnight')) then
    raise exception 'Choose a live trail.';
  end if;
  if action='invites' then
    return (select coalesce(jsonb_agg(jsonb_build_object('id', entry.id,'track',entry.track,
      'sender',arcade_private.player_name(entry.sender))),'[]') from (
        select r.id,r.track,i.sender from arcade_private.v83_mtb_invites i
        join arcade_private.v83_mtb_rooms r on r.id=i.room
        join public.arcade_profiles p on p.id=i.sender
        join arcade_private.v83_mtb_members m on m.room=r.id and m.player=i.sender and not m.left_room
        where i.recipient=who and r.start_at is null and r.expires_at>stamp
          and (p.banned_until is null or p.banned_until<=stamp)
          and arcade_private.are_friends(i.sender,who) and not arcade_private.v7_blocked(i.sender,who)
        order by r.expires_at desc limit 20
      ) entry);
  end if;

  if action in ('resume','create','queue','join','accept') then
    perform pg_advisory_xact_lock(hashtextextended('mtb-live-player:'||who::text,0));
    select r.* into race from arcade_private.v83_mtb_members m
      join arcade_private.v83_mtb_rooms r on r.id=m.room
      where m.player=who and not m.left_room and r.expires_at>stamp
        and (m.seen_at>stamp-interval '90 seconds' or r.start_at>stamp-interval '5 minutes')
      order by m.seen_at desc limit 1;
    if found and action in ('join','accept') and
      (action='join' and race.code is distinct from lower(room_code) or action='accept' and race.id is distinct from reference) then
      raise exception 'Leave your current room before joining another.';
    end if;
    if found then
      null;
    elsif action='resume' then
      return null;
    else
      if not arcade_private.v82_take_budget(who,'mtb-live-join',14,interval '5 minutes') then
        raise exception 'Too many room requests. Try again later.';
      end if;
      if action='queue' then
        perform pg_advisory_xact_lock(hashtextextended('mtb-live-queue:'||course,0));
        select r.* into race from arcade_private.v83_mtb_rooms r
          where r.track=course and r.visibility='public' and r.start_at is null and r.expires_at>stamp
            and exists(select 1 from arcade_private.v83_mtb_members m where m.room=r.id and not m.left_room
              and m.seen_at>stamp-interval '15 seconds')
            and (select count(*) from arcade_private.v83_mtb_members m where m.room=r.id and not m.left_room
              and m.seen_at>stamp-interval '15 seconds')<8
            and not exists(select 1 from arcade_private.v83_mtb_members m where m.room=r.id and not m.left_room
              and m.seen_at>stamp-interval '15 seconds' and arcade_private.v7_blocked(m.player,who))
          order by r.expires_at limit 1 for update of r;
      elsif action in ('join','accept') then
        select r.* into race from arcade_private.v83_mtb_rooms r
          where (action='join' and r.code=lower(room_code) or action='accept' and r.id=reference)
            and r.start_at is null and r.expires_at>stamp for update of r;
        if race.id is null or (action='accept' and not exists(
          select 1 from arcade_private.v83_mtb_invites i
          join public.arcade_profiles p on p.id=i.sender
          join arcade_private.v83_mtb_members m on m.room=i.room and m.player=i.sender and not m.left_room
          where i.room=race.id and i.recipient=who and (p.banned_until is null or p.banned_until<=stamp)
            and arcade_private.are_friends(i.sender,who) and not arcade_private.v7_blocked(i.sender,who)
        )) then return jsonb_build_object('error','Room unavailable.'); end if;
      end if;

      if race.id is null then
        insert into arcade_private.v83_mtb_rooms(host,track,visibility)
          values(who,course,case when action='queue' then 'public' else 'private' end) returning * into race;
      end if;
      if exists(select 1 from arcade_private.v83_mtb_members m where m.room=race.id and not m.left_room
        and m.seen_at>stamp-interval '15 seconds' and arcade_private.v7_blocked(m.player,who)) then
        return jsonb_build_object('error','Room unavailable.');
      end if;
      update arcade_private.v83_mtb_members m set left_room=true,ready=false
        where m.room=race.id and not m.left_room and m.seen_at<=stamp-interval '15 seconds';
      if (select count(*) from arcade_private.v83_mtb_members m where m.room=race.id and not m.left_room)>=8 then
        return jsonb_build_object('error','This room is full.');
      end if;
      insert into arcade_private.v83_mtb_members(room,player,bike,joined_at,seen_at)
        values(race.id,who,bike_id,stamp,stamp)
        on conflict(room,player) do update
          set left_room=false,ready=false,bike=excluded.bike,joined_at=excluded.joined_at,seen_at=excluded.seen_at;
      delete from arcade_private.v83_mtb_invites i where i.room=race.id and i.recipient=who;
    end if;
  elsif action in ('sync','ready','unready','start','leave','rematch','invite','invite-party') then
    select * into race from arcade_private.v83_mtb_rooms r where r.id=reference and r.expires_at>stamp;
    if race.id is null then raise exception 'Room unavailable.'; end if;
  else
    raise exception 'Unknown live race action.';
  end if;

  if action in ('ready','unready','start','leave','rematch','invite','invite-party') then
    select * into race from arcade_private.v83_mtb_rooms r where r.id=race.id for update;
  end if;
  select * into member from arcade_private.v83_mtb_members m where m.room=race.id and m.player=who and not m.left_room;
  if member.player is null then raise exception 'Room unavailable.'; end if;

  if action='leave' then
    update arcade_private.v83_mtb_members set left_room=true,ready=false,pose=null where room=race.id and player=who;
    delete from arcade_private.v83_mtb_invites where room=race.id and sender=who;
    return null;
  end if;

  if packet is not null and (action<>'sync' or coalesce(array_ndims(packet),0)<>1 or array_lower(packet,1)<>1
    or cardinality(packet)<>7 or array_position(packet,null::smallint) is not null
    or packet[1] not between 1 and 32767 or packet[2] not between 0 and 11000 or packet[3] not between -450 and 450
    or packet[4] not between 0 and 180 or packet[5] not between -160 and 160
    or packet[6] not between -160 and 160 or packet[7] not between 0 and 8) then
    raise exception 'Invalid rider position.';
  end if;
  if race.start_at is null or stamp>=race.start_at+interval '5 minutes'
    or not exists(select 1 from arcade_private.v83_mtb_results f join arcade_private.v83_mtb_members m on m.room=f.room and m.player=f.player
      where f.room=race.id and f.round=race.round and f.score is null and not m.left_room) then
    if not exists(select 1 from arcade_private.v83_mtb_members m join public.arcade_profiles p on p.id=m.player
      where m.room=race.id and m.player=race.host and not m.left_room and m.seen_at>stamp-interval '15 seconds'
        and (p.banned_until is null or p.banned_until<=stamp)) then
      select r.* into race from arcade_private.v83_mtb_rooms r where r.id=race.id for update;
      update arcade_private.v83_mtb_rooms r set host=(
        select m.player from arcade_private.v83_mtb_members m join public.arcade_profiles p on p.id=m.player
          where m.room=r.id and not m.left_room and m.seen_at>stamp-interval '15 seconds'
            and (p.banned_until is null or p.banned_until<=stamp) order by m.joined_at,m.player limit 1
      ) where r.id=race.id and not exists (
        select 1 from arcade_private.v83_mtb_members m join public.arcade_profiles p on p.id=m.player
          where m.room=r.id and m.player=r.host and not m.left_room and m.seen_at>stamp-interval '15 seconds'
            and (p.banned_until is null or p.banned_until<=stamp)
      ) returning * into race;
      if not found then select r.* into race from arcade_private.v83_mtb_rooms r where r.id=member.room; end if;
    end if;
  end if;

  if action='sync' and packet is not null and race.start_at<=stamp and stamp<race.start_at+interval '5 minutes' then
    -- Drop bursts and reordered packets. Positions are display-only.
    update arcade_private.v83_mtb_members m set pose=packet,pose_at=stamp,seen_at=stamp
      where m.room=race.id and m.player=who and not m.left_room
        and (m.pose_at is null or m.pose_at<=stamp-interval '180 milliseconds')
        and (m.pose is null or packet[1]>m.pose[1]);
  elsif member.seen_at<=stamp-interval '1 second' then
    update arcade_private.v83_mtb_members m set seen_at=greatest(m.seen_at,stamp)
      where m.room=race.id and m.player=who and not m.left_room;
  end if;

  if action in ('ready','unready','start','invite','invite-party') and race.start_at is not null then
    raise exception 'The race has already started.';
  end if;
  if action in ('ready','unready') then
    update arcade_private.v83_mtb_members m set ready=action='ready',bike=coalesce(bike_id,m.bike)
      where m.room=race.id and m.player=who;
  elsif action='invite' then
    select case when f.player_a=who then f.player_b else f.player_a end into target
      from arcade_private.friendships f where f.reference=friend_ref and f.accepted and who in (f.player_a,f.player_b);
    if target is null or arcade_private.v7_blocked(target,who) or
      exists(select 1 from public.arcade_profiles p where p.id=target and p.banned_until>stamp) then
      raise exception 'Choose an available friend.';
    end if;
    if not arcade_private.v82_take_budget(who,'mtb-live-invite',8,interval '1 hour') then
      raise exception 'Too many invitations. Try again later.';
    end if;
    insert into arcade_private.v83_mtb_invites(room,sender,recipient) values(race.id,who,target)
      on conflict(room,recipient) do update set sender=excluded.sender;
  elsif action='invite-party' then
    if who is distinct from race.host or race.visibility<>'private' then
      raise exception 'Create a private room to invite your party.';
    end if;
    perform pg_advisory_xact_lock(hashtextextended('pocket-arcade-v8:parties',0));
    select p.id into party_id from arcade_private.v8_parties p
      where p.leader=who and p.updated_at>stamp-interval '24 hours';
    if party_id is null or (select count(*) from arcade_private.v8_party_members m where m.party=party_id)<2
      or exists(select 1 from arcade_private.v8_party_members m join public.arcade_profiles p on p.id=m.player
        where m.party=party_id and (not m.ready or p.banned_until>stamp
          or m.player<>who and (not arcade_private.are_friends(who,m.player) or arcade_private.v7_blocked(who,m.player))))
    then raise exception 'Every party member must be ready and available.'; end if;
    if not arcade_private.v82_take_budget(who,'mtb-live-party',4,interval '1 hour') then
      raise exception 'Too many party invitations. Try again later.';
    end if;
    insert into arcade_private.v83_mtb_invites(room,sender,recipient)
      select race.id,who,m.player from arcade_private.v8_party_members m where m.party=party_id and m.player<>who
        and not exists(select 1 from arcade_private.v83_mtb_members r where r.room=race.id and r.player=m.player and not r.left_room)
      on conflict(room,recipient) do update set sender=excluded.sender;
  elsif action='start' then
    if who is distinct from race.host then raise exception 'Only the host can start the race.'; end if;
    select count(*) into live_riders from arcade_private.v83_mtb_members m
      where m.room=race.id and not m.left_room and m.seen_at>stamp-interval '15 seconds';
    if live_riders<2 or exists(select 1 from arcade_private.v83_mtb_members m
      left join public.arcade_profiles p on p.id=m.player
      where m.room=race.id and not m.left_room and m.seen_at>stamp-interval '15 seconds'
        and (not m.ready or p.username is null or p.banned_until>stamp)) or exists(
      select 1 from arcade_private.v83_mtb_members a join arcade_private.v83_mtb_members b on b.room=a.room and b.player>a.player
      where a.room=race.id and not a.left_room and not b.left_room and least(a.seen_at,b.seen_at)>stamp-interval '15 seconds'
        and arcade_private.v7_blocked(a.player,b.player)
    ) then raise exception 'At least two connected riders must be ready.'; end if;
    update arcade_private.v83_mtb_rooms set start_at=clock_timestamp()+interval '5 seconds',
      expires_at=clock_timestamp()+interval '45 minutes' where id=race.id returning * into race;
    insert into arcade_private.v83_mtb_results(room,round,player,track,bike,start_at)
      select race.id,race.round,m.player,race.track,m.bike,race.start_at from arcade_private.v83_mtb_members m
        where m.room=race.id and not m.left_room and m.seen_at>stamp-interval '15 seconds';
  end if;

  availability:=case
    when race.start_at is null then 'lobby'
    when stamp<race.start_at then 'countdown'
    when stamp>=race.start_at+interval '5 minutes' or not exists(
      select 1 from arcade_private.v83_mtb_results f join arcade_private.v83_mtb_members m on m.room=f.room and m.player=f.player
        where f.room=race.id and f.round=race.round and f.score is null and not m.left_room
    ) then 'results'
    else 'racing' end;
  if action='rematch' then
    if who is distinct from race.host or availability<>'results' then raise exception 'Results are still pending.'; end if;
    update arcade_private.v83_mtb_rooms set round=round+1,start_at=null,expires_at=stamp+interval '45 minutes'
      where id=race.id returning * into race;
    update arcade_private.v83_mtb_members set ready=false,pose=null,pose_at=null
      where room=race.id;
    availability:='lobby';
  end if;

  return jsonb_build_object('id',race.id,'code',race.code,'track',race.track,'round',race.round,'phase',availability,
    'host',race.host=who,'server',clock_timestamp(),'start',race.start_at,'visibility',race.visibility,
    'ticket',(select f.ticket from arcade_private.v83_mtb_results f where f.room=race.id and f.round=race.round and f.player=who),
    'riders',(select coalesce(jsonb_agg(jsonb_build_object('key',m.seat_key,'name',arcade_private.player_name(m.player),
      'me',m.player=who,'host',m.player=race.host,'bike',m.bike,'ready',m.ready,
      'connected',not m.left_room and m.seen_at>stamp-interval '15 seconds',
      'pose',case when m.pose_at>stamp-interval '2 seconds' and not m.left_room then m.pose end,
      'score',f.score,'left',m.left_room) order by m.joined_at,m.player),'[]')
      from arcade_private.v83_mtb_members m
      left join arcade_private.v83_mtb_results f on f.room=m.room and f.round=race.round and f.player=m.player
      where m.room=race.id and (availability='lobby' and not m.left_room and m.seen_at>stamp-interval '15 seconds'
        or availability<>'lobby' and f.ticket is not null)));
end;
$$;

-- Only the verifier service may finalise race times, and each round has its own ticket.
create function public.arcade_v83_mtb_verify(
  action text, rider uuid, ticket uuid, verification uuid default null, elapsed_ms integer default null, duration_ms integer default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  attempt arcade_private.v83_mtb_results;
  stamp timestamptz := clock_timestamp();
  token uuid;
begin
  if not exists(select 1 from public.arcade_profiles p where p.id=rider and p.username is not null
    and (p.banned_until is null or p.banned_until<=stamp)) then raise exception 'Rider unavailable.'; end if;
  select f.* into attempt from arcade_private.v83_mtb_results f where f.ticket=$3 and f.player=rider for update;
  if attempt.ticket is null then raise exception 'Live race ticket unavailable.'; end if;
  if attempt.score is not null then return jsonb_build_object('score',attempt.score); end if;
  if stamp<attempt.start_at or stamp>=attempt.start_at+interval '5 minutes' or not exists(
    select 1 from arcade_private.v83_mtb_rooms r join arcade_private.v83_mtb_members m on m.room=r.id
      where r.id=attempt.room and r.round=attempt.round and m.player=rider and not m.left_room
  ) then raise exception 'Live race ticket expired.'; end if;
  if action='claim' then
    if attempt.lease_until>stamp then raise exception 'This run is already being verified.'; end if;
    if not arcade_private.v82_take_budget(rider,'mtb-live-verify',10,interval '15 minutes') then
      raise exception 'Too many verification requests. Try again later.';
    end if;
    token:=gen_random_uuid();
    update arcade_private.v83_mtb_results f set lease=token,lease_until=stamp+interval '12 seconds' where f.ticket=$3;
    return jsonb_build_object('track',attempt.track,'bike',attempt.bike,'lease',token);
  elsif action='finish' then
    if attempt.lease_until is null or attempt.lease_until<=stamp or attempt.lease is distinct from verification then
      raise exception 'Race verification expired. Retry the recording.';
    end if;
    if elapsed_ms is null or elapsed_ms not between 26000 and 255000 or
      duration_ms is null or duration_ms not between 26000 and least(180000,elapsed_ms) or
      extract(epoch from stamp-attempt.start_at)*1000+400<duration_ms then
      raise exception 'Invalid live race time.';
    end if;
    update arcade_private.v83_mtb_results f set score=elapsed_ms,finished_at=stamp,lease=null,lease_until=null where f.ticket=$3;
    return jsonb_build_object('score',elapsed_ms);
  end if;
  raise exception 'Unknown verification action.';
end;
$$;

revoke all on function public.arcade_v83_mtb_live(text,uuid,text,text,text,smallint[],uuid) from public,anon,authenticated;
revoke all on function public.arcade_v83_mtb_verify(text,uuid,uuid,uuid,integer,integer) from public,anon,authenticated,service_role;
grant execute on function public.arcade_v83_mtb_live(text,uuid,text,text,text,smallint[],uuid) to authenticated;
grant execute on function public.arcade_v83_mtb_verify(text,uuid,uuid,uuid,integer,integer) to service_role;

commit;
