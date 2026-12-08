begin;

create table if not exists arcade_private.v81_golf_rooms (
  id uuid primary key default gen_random_uuid(),
  host uuid not null references public.arcade_profiles(id) on delete cascade,
  course smallint not null check (course between 0 and 2),
  holes smallint not null check (holes in (1,6)),
  hole smallint not null default 0 check (hole between 0 and 6),
  seat smallint not null default 1 check (seat between 1 and 4),
  phase text not null default 'lobby' check (phase in ('lobby','play','finished','closed')),
  revision integer not null default 0,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '2 hours'
);
create index if not exists v81_golf_rooms_host on arcade_private.v81_golf_rooms(host,expires_at);
create index if not exists v81_golf_rooms_expiry on arcade_private.v81_golf_rooms(expires_at);
create table if not exists arcade_private.v81_golf_players (
  room uuid references arcade_private.v81_golf_rooms(id) on delete cascade,
  player uuid references public.arcade_profiles(id) on delete cascade,
  seat smallint not null check (seat between 1 and 4),
  ready boolean not null default false,
  joined boolean not null default false,
  primary key(room,player),
  unique(room,seat)
);
create index if not exists v81_golf_players_player on arcade_private.v81_golf_players(player,room);
create table if not exists arcade_private.v81_golf_cards (
  room uuid,
  player uuid,
  hole smallint check (hole between 0 and 5),
  strokes smallint not null check (strokes between 1 and 12),
  primary key(room,player,hole),
  foreign key(room,player) references arcade_private.v81_golf_players(room,player) on delete cascade
);
alter table arcade_private.v81_golf_rooms enable row level security;
alter table arcade_private.v81_golf_players enable row level security;
alter table arcade_private.v81_golf_cards enable row level security;
revoke all on arcade_private.v81_golf_rooms,arcade_private.v81_golf_players,arcade_private.v81_golf_cards from public,anon,authenticated;

create or replace function public.arcade_v81_golf(
  action text default 'list', room_id uuid default null, friend_ref uuid default null,
  course_index integer default null, hole_count integer default null, ready_state boolean default null,
  turn_revision integer default null, strokes integer default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  game arcade_private.v81_golf_rooms;
  player_seat arcade_private.v81_golf_players;
  guest uuid;
  next_seat smallint;
begin
  perform arcade_private.require_username();
  if action='list' then
    return jsonb_build_object(
      'friends',(select coalesce(jsonb_agg(jsonb_build_object('ref',f.reference,'name',p.username) order by p.username),'[]')
        from arcade_private.friendships f join public.arcade_profiles p
          on p.id=case when f.player_a=who then f.player_b else f.player_a end
        where who in (f.player_a,f.player_b) and f.accepted and p.username is not null
          and coalesce(p.banned_until<=now(),true) and not arcade_private.v7_blocked(who,p.id)),
      'rooms',(select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc),'[]') from (
        select g.id,g.course,g.phase,g.created_at,p.joined,h.username as host
        from arcade_private.v81_golf_players p join arcade_private.v81_golf_rooms g on g.id=p.room
        join public.arcade_profiles h on h.id=g.host
        where p.player=who and g.expires_at>now() and g.phase<>'closed' and coalesce(h.banned_until<=now(),true)
          and not arcade_private.v7_blocked(who,g.host)
        order by g.created_at desc limit 20
      ) r));
  end if;
  if action='create' then
    if course_index is null or course_index not between 0 and 2 or hole_count is null or hole_count not in (1,6) then
      raise exception 'Choose a course and round length.';
    end if;
    perform arcade_private.v7_lock_players(who,who);
    perform arcade_private.v7_social_limit(who,'v81-golf-create',12);
    delete from arcade_private.v81_golf_rooms r where r.host=who and r.expires_at<=now();
    if exists(select 1 from arcade_private.v81_golf_rooms r where r.host=who and r.phase in ('lobby','play')) then
      raise exception 'Close your active golf room before starting another.';
    end if;
    insert into arcade_private.v81_golf_rooms(host,course,holes) values(who,course_index,hole_count) returning * into game;
    insert into arcade_private.v81_golf_players(room,player,seat,joined) values(game.id,who,1,true);
  else
    select * into game from arcade_private.v81_golf_rooms r where r.id=room_id for update;
    select * into player_seat from arcade_private.v81_golf_players p where p.room=room_id and p.player=who;
    if player_seat.room is null or game.expires_at<=now() or game.phase='closed' then raise exception 'Golf room unavailable.'; end if;

    if action='leave' then
      if game.host=who or game.phase='play' and player_seat.joined then
        update arcade_private.v81_golf_rooms r set phase='closed' where r.id=game.id;
      elsif game.phase='lobby' then
        delete from arcade_private.v81_golf_players p where p.room=game.id and p.player=who;
      end if;
      return jsonb_build_object('closed',true);
    end if;
    if exists(select 1 from arcade_private.v81_golf_players p join public.arcade_profiles u on u.id=p.player
      where p.room=game.id and p.player<>who and (p.joined or p.player=game.host)
        and (arcade_private.v7_blocked(who,p.player) or u.banned_until>now())) then raise exception 'Golf room unavailable.'; end if;
    if not player_seat.joined and action not in ('join','get') then raise exception 'Accept the invitation first.'; end if;

    if action='invite' then
      if game.host<>who or game.phase<>'lobby' then raise exception 'Only the host can invite before play.'; end if;
      select case when f.player_a=who then f.player_b else f.player_a end into guest from arcade_private.friendships f
        where f.reference=$3 and f.accepted and who in (f.player_a,f.player_b);
      if guest is null or arcade_private.v7_blocked(who,guest) or exists(select 1 from public.arcade_profiles p where p.id=guest and p.banned_until>now()) then
        raise exception 'Choose an available friend.';
      end if;
      if not exists(select 1 from arcade_private.v81_golf_players p where p.room=game.id and p.player=guest) then
        select min(n) into next_seat from generate_series(2,4) n where not exists(
          select 1 from arcade_private.v81_golf_players p where p.room=game.id and p.seat=n);
        if next_seat is null then raise exception 'All four golf seats are reserved.'; end if;
        perform arcade_private.v7_social_limit(who,'v81-golf-invite',12);
        insert into arcade_private.v81_golf_players(room,player,seat) values(game.id,guest,next_seat);
      end if;
    elsif action='join' then
      if game.phase<>'lobby' then raise exception 'This round already started.'; end if;
      if not arcade_private.are_friends(who,game.host) and who<>game.host then raise exception 'Invitation unavailable.'; end if;
      update arcade_private.v81_golf_players p set joined=true where p.room=game.id and p.player=who;
    elsif action='ready' then
      if game.phase<>'lobby' or ready_state is null then raise exception 'Readiness can only change in the lobby.'; end if;
      update arcade_private.v81_golf_players p set ready=ready_state where p.room=game.id and p.player=who;
    elsif action='start' then
      if game.host<>who or game.phase<>'lobby' then raise exception 'Only the host can start.'; end if;
      if (select count(*) from arcade_private.v81_golf_players p where p.room=game.id and p.joined)<2
        or exists(select 1 from arcade_private.v81_golf_players p where p.room=game.id and p.joined and not p.ready) then
        raise exception 'At least two joined players must be ready.';
      end if;
      if exists(select 1 from arcade_private.v81_golf_players a join arcade_private.v81_golf_players b on b.room=a.room and b.seat>a.seat
        where a.room=game.id and a.joined and b.joined and arcade_private.v7_blocked(a.player,b.player)) then
        raise exception 'An invited player is unavailable.';
      end if;
      delete from arcade_private.v81_golf_players p where p.room=game.id and not p.joined;
      update arcade_private.v81_golf_rooms r set phase='play',revision=revision+1 where r.id=game.id returning * into game;
    elsif action='score' then
      if game.phase<>'play' or game.seat<>player_seat.seat or turn_revision is distinct from game.revision then
        raise exception 'This turn has changed. Refresh the scorecard.';
      end if;
      if strokes is null or strokes not between 1 and 12 then raise exception 'Enter a score from 1 to 12 strokes.'; end if;
      insert into arcade_private.v81_golf_cards(room,player,hole,strokes) values(game.id,who,game.hole,$8);
      select min(p.seat) into next_seat from arcade_private.v81_golf_players p where p.room=game.id and p.seat>game.seat and p.joined;
      update arcade_private.v81_golf_rooms r set seat=coalesce(next_seat,1),
        hole=r.hole+case when next_seat is null then 1 else 0 end,
        phase=case when next_seat is null and r.hole+1=r.holes then 'finished' else 'play' end,
        revision=r.revision+1 where r.id=game.id returning * into game;
    elsif action is distinct from 'get' then raise exception 'Unknown golf room action.';
    end if;
  end if;

  return jsonb_build_object('id',game.id,'course',game.course,'holes',game.holes,'hole',game.hole,'seat',game.seat,
    'phase',game.phase,'revision',game.revision,'host',game.host=who,
    'players',(select coalesce(jsonb_agg(jsonb_build_object('seat',p.seat,'name',u.username,'mine',p.player=who,
      'joined',p.joined,'ready',p.ready,'scores',(select coalesce(jsonb_agg(c.strokes order by c.hole),'[]')
      from arcade_private.v81_golf_cards c where c.room=game.id and c.player=p.player)) order by p.seat),'[]')
      from arcade_private.v81_golf_players p join public.arcade_profiles u on u.id=p.player where p.room=game.id));
end;
$$;
revoke all on function public.arcade_v81_golf(text,uuid,uuid,integer,integer,boolean,integer,integer) from public,anon,authenticated;
grant execute on function public.arcade_v81_golf(text,uuid,uuid,integer,integer,boolean,integer,integer) to authenticated;
commit;
