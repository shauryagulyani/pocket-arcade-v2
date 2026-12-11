begin;

create table arcade_private.v84_seasons (
  id text primary key check (id collate "C" ~ '^[a-z0-9-]{3,24}$'),
  name text not null check (length(name) between 3 and 48),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  constraint v84_season_length check (ends_at > starts_at and ends_at <= starts_at + interval '180 days'),
  exclude using gist (tstzrange(starts_at,ends_at,'[)') with &&)
);
insert into arcade_private.v84_seasons values
  ('summit-circuit','Summit Circuit','2026-12-11 00:00 UTC','2027-03-12 00:00 UTC');

alter table arcade_private.v83_mtb_rooms
  add column v84_access text check(v84_access in ('ranked','event')),
  add column v84_opens_at timestamptz;

create table arcade_private.v84_ranked_rooms (
  room uuid primary key references arcade_private.v83_mtb_rooms(id) on delete cascade,
  season text not null references arcade_private.v84_seasons(id),
  opened_at timestamptz not null default clock_timestamp()
);
create index v84_open_ranked_rooms on arcade_private.v84_ranked_rooms(season,opened_at);
create table arcade_private.v84_ratings (
  season text references arcade_private.v84_seasons(id),
  player uuid references public.arcade_profiles(id) on delete cascade,
  game text check (game='mtb-downhill'),
  rating integer not null default 1000 check (rating between 100 and 3000),
  matches integer not null default 0 check (matches>=0),
  wins integer not null default 0 check (wins between 0 and matches),
  primary key (season,game,player)
);
create index v84_season_rating on arcade_private.v84_ratings(season,game,rating desc,player) where matches>=5;

create table arcade_private.v84_ranked_rounds (
  room uuid references arcade_private.v84_ranked_rooms(room) on delete cascade,
  round integer,
  starts_at timestamptz not null,
  settled_at timestamptz,
  counted boolean not null default false,
  primary key (room,round)
);
create table arcade_private.v84_rank_events (
  room uuid,
  round integer,
  player uuid references public.arcade_profiles(id) on delete cascade,
  before_rating integer not null,
  after_rating integer not null,
  matches integer not null,
  place integer,
  score integer,
  primary key (room,round,player),
  foreign key (room,round) references arcade_private.v84_ranked_rounds(room,round) on delete cascade
);
create index v84_player_rating_events on arcade_private.v84_rank_events(player,room,round);
alter table arcade_private.v84_seasons enable row level security;
alter table arcade_private.v84_ranked_rooms enable row level security;
alter table arcade_private.v84_ratings enable row level security;
alter table arcade_private.v84_ranked_rounds enable row level security;
alter table arcade_private.v84_rank_events enable row level security;
revoke all on arcade_private.v84_seasons,arcade_private.v84_ranked_rooms,arcade_private.v84_ratings,
  arcade_private.v84_ranked_rounds,arcade_private.v84_rank_events from public,anon,authenticated;

create function arcade_private.v84_division(rating integer, matches integer)
returns text language sql immutable set search_path='' as $$
  select case when matches<5 then 'Placement' when rating<850 then 'Bronze' when rating<1050 then 'Silver'
    when rating<1250 then 'Gold' when rating<1450 then 'Platinum' when rating<1650 then 'Diamond'
    when rating<1850 then 'Elite' else 'Champion' end
$$;

create function arcade_private.v84_elo(ours integer, theirs integer, actual numeric)
returns numeric language sql immutable set search_path='' as $$
  select actual-1/(1+power(10::numeric,(theirs-ours)::numeric/400))
$$;

-- Only server-verified finish times and the registered seats contribute to settlement.
create function arcade_private.v84_settle_mtb(match_room uuid, match_round integer)
returns void language plpgsql set search_path='' as $$
declare
  event arcade_private.v84_ranked_rounds;
  season_id text;
  stamp timestamptz := clock_timestamp();
begin
  select * into event from arcade_private.v84_ranked_rounds s
    where s.room=match_room and s.round=match_round and s.settled_at is null for update;
  if event.room is null then return; end if;
  if stamp<event.starts_at then return; end if;
  perform 1 from arcade_private.v83_mtb_results r where r.room=match_room and r.round=match_round order by r.player for update;
  if stamp<event.starts_at+interval '5 minutes' and exists (
    select 1 from arcade_private.v83_mtb_results r
    join arcade_private.v83_mtb_members m on m.room=r.room and m.player=r.player
    where r.room=match_room and r.round=match_round and r.score is null and not m.left_room
  ) then return; end if;
  if (select count(*) from arcade_private.v83_mtb_results r where r.room=match_room and r.round=match_round)<2
    or not exists(select 1 from arcade_private.v83_mtb_results r where r.room=match_room and r.round=match_round and r.score is not null) then
    update arcade_private.v84_ranked_rounds s set settled_at=stamp where s.room=match_room and s.round=match_round;
    return;
  end if;
  select s.season into season_id from arcade_private.v84_ranked_rooms s where s.room=match_room;
  insert into arcade_private.v84_ratings(season,game,player)
    select season_id,'mtb-downhill',r.player from arcade_private.v83_mtb_results r
    where r.room=match_room and r.round=match_round order by r.player on conflict do nothing;
  perform 1 from arcade_private.v84_ratings a
    join arcade_private.v83_mtb_results r on r.player=a.player and r.room=match_room and r.round=match_round
    where a.season=season_id and a.game='mtb-downhill' order by a.player for update of a;

  with field as (
    select r.player,r.score,a.rating,a.matches,
      case when r.score is not null then rank() over (order by r.score nulls last)::integer end as place
    from arcade_private.v83_mtb_results r join arcade_private.v84_ratings a on a.player=r.player
    where r.room=match_room and r.round=match_round and a.season=season_id and a.game='mtb-downhill'
  ), changes as (
    select f.player,f.score,f.place,f.rating,f.matches,
      round((case when f.matches<5 then 48 else 32 end)*
        avg(arcade_private.v84_elo(f.rating,r.rating,case when f.score is not distinct from r.score then .5
          when f.score is not null and (r.score is null or f.score<r.score) then 1 else 0 end)))::integer as delta
    from field f join field r on f.player<>r.player
    group by f.player,f.score,f.place,f.rating,f.matches
  )
  insert into arcade_private.v84_rank_events(room,round,player,before_rating,after_rating,matches,place,score)
    select match_room,match_round,player,rating,greatest(100,least(3000,rating+delta)),matches+1,place,score from changes;
  update arcade_private.v84_ratings a set
    rating=e.after_rating,matches=e.matches,wins=a.wins+case when e.place=1 then 1 else 0 end
    from arcade_private.v84_rank_events e
    where e.room=match_room and e.round=match_round and a.player=e.player and a.season=season_id and a.game='mtb-downhill';
  update arcade_private.v84_ranked_rounds s set settled_at=stamp,counted=true where s.room=match_room and s.round=match_round;
end;
$$;

create function arcade_private.v84_settle_player_mtb(who uuid)
returns void language plpgsql set search_path='' as $$
declare pending record;
begin
  for pending in
    select m.room,m.round from arcade_private.v83_mtb_results m
    join arcade_private.v84_ranked_rounds e on e.room=m.room and e.round=m.round
    where m.player=who and e.settled_at is null and e.starts_at<=clock_timestamp()
    order by e.starts_at,m.room limit 5
  loop
    perform arcade_private.v84_settle_mtb(pending.room,pending.round);
  end loop;
end;
$$;

alter function public.arcade_v83_mtb_live(text,uuid,text,text,text,smallint[],uuid) set schema arcade_private;
alter function arcade_private.arcade_v83_mtb_live(text,uuid,text,text,text,smallint[],uuid) rename to v84_mtb_room_engine;
revoke all on function arcade_private.v84_mtb_room_engine(text,uuid,text,text,text,smallint[],uuid) from public,anon,authenticated;

create function arcade_private.v84_mtb_snapshot(snapshot jsonb, who uuid)
returns jsonb language plpgsql set search_path='' as $$
declare
  race uuid := (snapshot->>'id')::uuid;
  round_number integer := (snapshot->>'round')::integer;
  season_id text;
  adjustment jsonb;
begin
  if race is null then return snapshot; end if;
  select r.season into season_id from arcade_private.v84_ranked_rooms r where r.room=race;
  if season_id is null then
    if exists(select 1 from arcade_private.v83_mtb_rooms r where r.id=race and r.v84_access='event') then
      return (snapshot-'code')||jsonb_build_object('mode','event');
    end if;
    return snapshot;
  end if;
  if snapshot->>'phase'='results' then
    perform arcade_private.v84_settle_mtb(race,round_number);
    select jsonb_build_object('rating',e.after_rating,'change',e.after_rating-e.before_rating,
      'matches',e.matches,'division',arcade_private.v84_division(e.after_rating,e.matches),
      'previous',arcade_private.v84_division(e.before_rating,e.matches-1),'place',e.place)
    into adjustment from arcade_private.v84_rank_events e where e.room=race and e.round=round_number and e.player=who;
  end if;
  return (snapshot-'code')||jsonb_build_object('mode','ranked','season',season_id,'adjustment',adjustment);
end;
$$;

create function public.arcade_v83_mtb_live(
  action text, reference uuid default null, course text default null, bike_id text default null,
  room_code text default null, packet smallint[] default null, friend_ref uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  who uuid := auth.uid();
  kind text;
  snapshot jsonb;
  ending_round integer;
  access_type text;
  opens_at timestamptz;
begin
  perform arcade_private.require_username();
  if action='join' and exists(select 1 from arcade_private.v83_mtb_rooms r
    where r.code=lower(room_code) and r.v84_access is not null) then
    return jsonb_build_object('error','Join this room from its competition.');
  end if;
  if action in ('start','accept','invite','invite-party','rematch','leave') then
    select r.v84_access,r.v84_opens_at into access_type,opens_at from arcade_private.v83_mtb_rooms r where r.id=reference;
    if access_type='event' then
      if action in ('invite','invite-party','accept','rematch') then raise exception 'Manage entry from the tournament.'; end if;
      if action='start' and opens_at>clock_timestamp() then raise exception 'The scheduled heat has not opened.'; end if;
    end if;
    select v.season into kind from arcade_private.v84_ranked_rooms v where v.room=reference;
    if kind is not null then
      if action in ('invite','invite-party','accept','rematch') then raise exception 'Use matchmaking for your next ranked race.'; end if;
      if action='start' and not exists(select 1 from arcade_private.v84_seasons s
        where s.id=kind and s.starts_at<=clock_timestamp() and s.ends_at>clock_timestamp()+interval '5 seconds') then
        raise exception 'The ranked season has ended. Rejoin matchmaking.';
      end if;
      if action='leave' then
        select r.round into ending_round from arcade_private.v83_mtb_rooms r where r.id=reference;
      end if;
    end if;
  end if;
  snapshot:=arcade_private.v84_mtb_room_engine(action,reference,course,bike_id,room_code,packet,friend_ref);
  if action='start' and kind is not null then
    insert into arcade_private.v84_ranked_rounds(room,round,starts_at)
      values(reference,(snapshot->>'round')::integer,(snapshot->>'start')::timestamptz);
  elsif ending_round is not null then
    perform arcade_private.v84_settle_mtb(reference,ending_round);
  end if;
  return arcade_private.v84_mtb_snapshot(snapshot,who);
end;
$$;

create function public.arcade_v84_ranked_mtb(
  action text default 'career', course text default null, bike_id text default null, season_ref text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  who uuid := auth.uid();
  stamp timestamptz := clock_timestamp();
  season arcade_private.v84_seasons;
  current_rating integer;
  old_room jsonb;
  seat_room uuid;
  rating arcade_private.v84_ratings;
begin
  perform arcade_private.require_username();
  if action is null or action not in ('queue','career','board') then raise exception 'Unknown ranked race action.'; end if;
  select * into season from arcade_private.v84_seasons s
    where (season_ref is not null and s.id=season_ref and s.starts_at<=stamp
      or season_ref is null and stamp>=s.starts_at and stamp<s.ends_at) limit 1;
  if action='queue' then
    if season_ref is not null or season.id is null or stamp+interval '5 seconds'>=season.ends_at then
      raise exception 'Ranked matchmaking is between seasons.';
    end if;
    if course is null or course not in ('pinewood','redstone','adelaide','frozen','gravity','midnight')
      or bike_id is null or bike_id not in ('hardtail','trail','sprint','enduro','downhill') then raise exception 'Choose a trail and bike.'; end if;
    perform pg_advisory_xact_lock(hashtextextended('mtb-live-player:'||who::text,0));
    old_room:=arcade_private.v84_mtb_room_engine('resume',bike_id=>bike_id);
    if old_room is not null then
      return arcade_private.v84_mtb_snapshot(old_room,who);
    end if;
    perform arcade_private.v84_settle_player_mtb(who);
    if exists(select 1 from arcade_private.v83_mtb_results f join arcade_private.v84_ranked_rounds r on r.room=f.room and r.round=f.round
      where f.player=who and r.settled_at is null) then raise exception 'Your previous ranked race is still in progress.'; end if;
    if not arcade_private.v82_take_budget(who,'mtb-live-join',14,interval '5 minutes') then
      raise exception 'Too many room requests. Try again later.';
    end if;
    perform pg_advisory_xact_lock(hashtextextended('mtb-ranked:'||season.id||':'||course,0));
    select coalesce((select a.rating from arcade_private.v84_ratings a where a.season=season.id
      and a.game='mtb-downhill' and a.player=who),1000) into current_rating;
    select r.id into seat_room from arcade_private.v84_ranked_rooms q
      join arcade_private.v83_mtb_rooms r on r.id=q.room
      where q.season=season.id and r.track=course and r.start_at is null and r.expires_at>stamp
        and (select count(*) from arcade_private.v83_mtb_members m where m.room=r.id and not m.left_room
          and m.seen_at>stamp-interval '15 seconds') between 1 and 7
        and not exists (select 1 from arcade_private.v83_mtb_members m
          join public.arcade_profiles p on p.id=m.player
          left join arcade_private.v84_ratings a on a.player=m.player and a.season=season.id and a.game='mtb-downhill'
          where m.room=r.id and not m.left_room and m.seen_at>stamp-interval '15 seconds'
            and (abs(current_rating-coalesce(a.rating,1000))>least(425,125+25*floor(greatest(0,extract(epoch from stamp-q.opened_at))/10))
              or p.banned_until>stamp or arcade_private.v7_blocked(m.player,who)))
      order by q.opened_at,r.id limit 1 for update of r;
    if seat_room is null then
      insert into arcade_private.v83_mtb_rooms(host,track,visibility,v84_access) values(who,course,'private','ranked') returning id into seat_room;
      insert into arcade_private.v84_ranked_rooms(room,season) values(seat_room,season.id);
    end if;
    update arcade_private.v83_mtb_members m set left_room=true,ready=false
      where m.room=seat_room and not m.left_room and m.seen_at<=stamp-interval '15 seconds';
    insert into arcade_private.v83_mtb_members(room,player,bike,joined_at,seen_at)
      values(seat_room,who,bike_id,stamp,stamp)
      on conflict(room,player) do update set left_room=false,ready=false,bike=excluded.bike,
        joined_at=excluded.joined_at,seen_at=excluded.seen_at;
    old_room:=arcade_private.v84_mtb_room_engine('sync',reference=>seat_room);
    return arcade_private.v84_mtb_snapshot(old_room,who);
  end if;
  if action='board' then
    return (select coalesce(jsonb_agg(to_jsonb(entry)),'[]') from (
      select p.username as rider,a.rating,a.matches,arcade_private.v84_division(a.rating,a.matches) as division,a.player=who as mine
      from arcade_private.v84_ratings a join public.arcade_profiles p on p.id=a.player
      where a.season=season.id and a.game='mtb-downhill' and a.matches>=5
        and p.username is not null and coalesce(p.banned_until<=stamp,true)
      order by a.rating desc,p.username,a.player limit 25
    ) entry);
  end if;
  perform arcade_private.v84_settle_player_mtb(who);
  select * into rating from arcade_private.v84_ratings a where a.season=season.id and a.game='mtb-downhill' and a.player=who;
  return jsonb_build_object('season',season.id,'name',season.name,'ends',season.ends_at,'rating',coalesce(rating.rating,1000),
    'matches',coalesce(rating.matches,0),'wins',coalesce(rating.wins,0),
    'division',arcade_private.v84_division(coalesce(rating.rating,1000),coalesce(rating.matches,0)),
    'history',(select coalesce(jsonb_agg(to_jsonb(entry)),'[]') from (
      select r.track,e.place,e.score,e.before_rating as before,e.after_rating as after,m.settled_at as finished,q.season
      from arcade_private.v84_rank_events e join arcade_private.v84_ranked_rounds m using(room,round)
      join arcade_private.v84_ranked_rooms q using(room) join arcade_private.v83_mtb_rooms r on r.id=q.room
      where e.player=who order by m.settled_at desc,e.room limit 30
    ) entry));
end;
$$;

revoke all on function arcade_private.v84_division(integer,integer),arcade_private.v84_elo(integer,integer,numeric),
  arcade_private.v84_settle_mtb(uuid,integer),arcade_private.v84_settle_player_mtb(uuid),
  arcade_private.v84_mtb_snapshot(jsonb,uuid),public.arcade_v83_mtb_live(text,uuid,text,text,text,smallint[],uuid),
  public.arcade_v84_ranked_mtb(text,text,text,text) from public,anon,authenticated;
grant execute on function public.arcade_v83_mtb_live(text,uuid,text,text,text,smallint[],uuid),
  public.arcade_v84_ranked_mtb(text,text,text,text) to authenticated;

commit;
