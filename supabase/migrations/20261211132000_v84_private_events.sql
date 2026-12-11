begin;
create table arcade_private.v84_events (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default left(replace(gen_random_uuid()::text,'-',''),16),
  organizer uuid references public.arcade_profiles(id) on delete cascade,
  club uuid references arcade_private.v8_clubs(id) on delete cascade,
  title text not null check(length(title) between 3 and 42),
  track text not null check(track in ('pinewood','redstone','adelaide','frozen','gravity','midnight')),
  capacity integer not null check(capacity between 2 and 8),
  advance_count integer not null check(advance_count between 2 and 3),
  opens_at timestamptz not null,
  created_at timestamptz not null default clock_timestamp(),
  phase text not null default 'signup' check(phase in ('signup','qualifier','final','complete','cancelled'))
);
create index v84_club_events on arcade_private.v84_events(club,opens_at);
create index v84_organized_events on arcade_private.v84_events(organizer,opens_at);
create table arcade_private.v84_event_entries (
  event uuid references arcade_private.v84_events(id) on delete cascade,
  player uuid references public.arcade_profiles(id) on delete cascade,
  joined_at timestamptz not null default clock_timestamp(),
  primary key(event,player)
);
create index v84_player_events on arcade_private.v84_event_entries(player,event);
create table arcade_private.v84_event_heats (
  event uuid references arcade_private.v84_events(id) on delete cascade,
  round text check(round in ('qualifier','final')),
  number integer check(number in (1,2)),
  room uuid unique not null references arcade_private.v83_mtb_rooms(id),
  primary key(event,round,number)
);
create table arcade_private.v84_event_seats (
  room uuid references arcade_private.v84_event_heats(room) on delete cascade,
  player uuid references public.arcade_profiles(id) on delete cascade,
  primary key(room,player)
);
create table arcade_private.v84_trophies (
  event uuid,
  player uuid references public.arcade_profiles(id) on delete cascade,
  title text not null,
  track text not null,
  earned_at timestamptz not null default clock_timestamp(),
  score integer not null,
  primary key(event,player)
);
create index v84_player_trophies on arcade_private.v84_trophies(player,earned_at desc);
alter table arcade_private.v84_events enable row level security;
alter table arcade_private.v84_event_entries enable row level security;
alter table arcade_private.v84_event_heats enable row level security;
alter table arcade_private.v84_event_seats enable row level security;
alter table arcade_private.v84_trophies enable row level security;
revoke all on arcade_private.v84_events,arcade_private.v84_event_entries,arcade_private.v84_event_heats,
  arcade_private.v84_event_seats,arcade_private.v84_trophies from public,anon,authenticated;

insert into arcade_private.v8_season_cosmetics values
  ('mtb-event-winner','badge','Trail Cup Winner','#e6b950');

create function arcade_private.v84_can_enter_event(event arcade_private.v84_events, who uuid)
returns boolean language sql stable set search_path='' as $$
  select $1.organizer=$2 or (
    not arcade_private.v7_blocked($1.organizer,$2) and
    case when $1.club is null then arcade_private.are_friends($1.organizer,$2)
      else exists (select 1 from arcade_private.v8_club_members m where m.player=$2 and m.club=$1.club) end
  )
$$;

create function arcade_private.v84_open_heat(e arcade_private.v84_events, stage text, heat integer, riders uuid[])
returns void language plpgsql set search_path='' as $$
declare room_id uuid;
begin
  insert into arcade_private.v83_mtb_rooms(host,track,visibility,v84_access,v84_opens_at,expires_at)
    values(riders[1],e.track,'private','event',greatest(e.opens_at,clock_timestamp()),clock_timestamp()+interval '35 minutes')
    returning id into room_id;
  insert into arcade_private.v84_event_heats(event,round,number,room) values(e.id,stage,heat,room_id);
  insert into arcade_private.v84_event_seats(room,player) select room_id,unnest(riders);
end;
$$;

create function public.arcade_v84_events(
  action text default 'list', reference uuid default null, event_code text default null, course text default null,
  label text default null, opens timestamptz default null, seats integer default null, qualifying integer default null,
  club_event boolean default false, bike_id text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  who uuid := auth.uid();
  stamp timestamptz := clock_timestamp();
  cup arcade_private.v84_events;
  club_id uuid;
  enrolled integer;
  heat_count integer;
  riders uuid[];
  room_id uuid;
  previous jsonb;
begin
  perform arcade_private.require_username();
  if action='list' then
    return (select coalesce(jsonb_agg(to_jsonb(listing) order by listing.scheduled desc),'[]') from (
      select e.id,e.title,e.track,e.phase,e.opens_at as scheduled,e.club is not null as club,
        e.organizer=who as host, exists(select 1 from arcade_private.v84_event_entries m where m.event=e.id and m.player=who) as joined
      from arcade_private.v84_events e
      where e.organizer=who or (arcade_private.v84_can_enter_event(e,who) and (
        e.club is not null or exists(select 1 from arcade_private.v84_event_entries m where m.event=e.id and m.player=who)))
      order by e.opens_at desc limit 30
    ) listing);
  elsif action='create' then
    if label is null or length(btrim(label)) not between 3 and 42
      or course is null or course not in ('pinewood','redstone','adelaide','frozen','gravity','midnight')
      or seats is null or seats not between 2 and 8 or qualifying is null or qualifying not between 2 and 3
      or opens is null or opens<stamp-interval '2 minutes' or opens>stamp+interval '30 days' then
      raise exception 'Choose a tournament name, trail, capacity and start time.';
    end if;
    if club_event then
      select m.club into club_id from arcade_private.v8_club_members m
        where m.player=who and m.role in ('owner','moderator');
      if club_id is null then raise exception 'A club owner or moderator schedules club tournaments.'; end if;
    end if;
    if not arcade_private.v82_take_budget(who,'v84-event-create',4,interval '24 hours') then
      raise exception 'Tournament creation limit reached.';
    end if;
    insert into arcade_private.v84_events(organizer,club,title,track,capacity,advance_count,opens_at)
      values(who,club_id,btrim(label),course,seats,qualifying,opens) returning * into cup;
    insert into arcade_private.v84_event_entries(event,player) values(cup.id,who);
  elsif action in ('get','join','open','advance','seat','leave','cancel') then
    if action='seat' then perform pg_advisory_xact_lock(hashtextextended('mtb-live-player:'||who::text,0)); end if;
    select e.* into cup from arcade_private.v84_events e
      where (reference is not null and e.id=reference or action='join' and e.code=lower(event_code)) for update;
    if cup.id is null or not coalesce(arcade_private.v84_can_enter_event(cup,who),false) then
      if action='join' then return jsonb_build_object('error','Tournament unavailable.'); end if;
      raise exception 'Tournament unavailable.';
    end if;
    if action<>'join' and cup.organizer<>who and cup.club is null and not exists (
      select 1 from arcade_private.v84_event_entries m where m.event=cup.id and m.player=who
    ) then raise exception 'Join the tournament to view it.'; end if;
    if action in ('open','advance','cancel') and cup.organizer<>who then raise exception 'Only the organizer manages rounds.'; end if;
    if action='join' then
      if cup.phase<>'signup' then raise exception 'Registration is closed.'; end if;
      if (select count(*) from arcade_private.v84_event_entries m where m.event=cup.id)>=cup.capacity
        and not exists(select 1 from arcade_private.v84_event_entries m where m.event=cup.id and m.player=who) then
        raise exception 'This tournament is full.';
      end if;
      insert into arcade_private.v84_event_entries(event,player) values(cup.id,who) on conflict do nothing;
    elsif action='leave' then
      if cup.phase<>'signup' or cup.organizer=who then raise exception 'Registration is closed or you are the organizer.'; end if;
      delete from arcade_private.v84_event_entries m where m.event=cup.id and m.player=who;
      return null;
    elsif action='cancel' then
      if cup.phase<>'signup' then raise exception 'Registration has already closed.'; end if;
      update arcade_private.v84_events e set phase='cancelled' where e.id=cup.id returning * into cup;
    elsif action='open' then
      if cup.phase<>'signup' or stamp<cup.opens_at-interval '10 minutes' or stamp>cup.opens_at+interval '1 day' then
        raise exception 'Open qualifiers near the scheduled start.';
      end if;
      select count(*) into enrolled from arcade_private.v84_event_entries m
        join public.arcade_profiles p on p.id=m.player
        where m.event=cup.id and coalesce(p.banned_until<=stamp,true) and arcade_private.v84_can_enter_event(cup,m.player);
      if enrolled<2 then raise exception 'At least two eligible riders must be registered.'; end if;
      heat_count:=case when enrolled>=5 then 2 else 1 end;
      for heat in 1..heat_count loop
        select array_agg(ordered.player order by ordered.seed) into riders from (
          select m.player,row_number() over(order by coalesce(a.rating,1000) desc,m.joined_at,m.player)-1 as seed
          from arcade_private.v84_event_entries m join public.arcade_profiles p on p.id=m.player
          left join arcade_private.v84_seasons s on s.starts_at<=stamp and s.ends_at>stamp
          left join arcade_private.v84_ratings a on a.season=s.id and a.game='mtb-downhill' and a.player=m.player
          where m.event=cup.id and coalesce(p.banned_until<=stamp,true) and arcade_private.v84_can_enter_event(cup,m.player)
        ) ordered where (ordered.seed%heat_count)+1=heat;
        perform arcade_private.v84_open_heat(cup,'qualifier',heat,riders);
      end loop;
      update arcade_private.v84_events e set phase='qualifier' where e.id=cup.id returning * into cup;
    elsif action='seat' then
      if bike_id is null or bike_id not in ('hardtail','trail','sprint','enduro','downhill') then raise exception 'Choose a bike.'; end if;
      select r.id into room_id from arcade_private.v84_event_heats h
        join arcade_private.v84_event_seats a on a.room=h.room and a.player=who
        join arcade_private.v83_mtb_rooms r on r.id=h.room and r.expires_at>stamp
        where h.event=cup.id and h.round=cup.phase for update of r;
      if room_id is null then raise exception 'You have no seat in this round.'; end if;
      previous:=arcade_private.v84_mtb_room_engine('resume',bike_id=>bike_id);
      if previous is not null and (previous->>'id')::uuid<>room_id then
        if previous->>'phase'='results' and exists (
          select 1 from arcade_private.v84_event_heats h where h.event=cup.id and h.room=(previous->>'id')::uuid
        ) then
          perform arcade_private.v84_mtb_room_engine('leave',reference=>(previous->>'id')::uuid);
          previous:=null;
        else raise exception 'Leave your current live room before opening this heat.';
        end if;
      end if;
      if previous is null then
        if exists(select 1 from arcade_private.v83_mtb_rooms r where r.id=room_id and r.start_at is not null) then
          raise exception 'This heat has already started.';
        end if;
        if exists(select 1 from arcade_private.v83_mtb_members m where m.room=room_id and not m.left_room
          and arcade_private.v7_blocked(who,m.player)) then raise exception 'Heat unavailable.'; end if;
        insert into arcade_private.v83_mtb_members(room,player,bike,seen_at) values(room_id,who,bike_id,stamp)
          on conflict(room,player) do update set left_room=false,ready=false,bike=excluded.bike,seen_at=excluded.seen_at;
      end if;
      return jsonb_build_object('room',room_id);
    elsif action='advance' then
      if cup.phase not in ('qualifier','final') then raise exception 'There is no active round.'; end if;
      perform 1 from arcade_private.v84_event_heats h join arcade_private.v83_mtb_rooms r on r.id=h.room
        where h.event=cup.id and h.round=cup.phase order by r.id for update of r;
      perform 1 from arcade_private.v84_event_heats h join arcade_private.v83_mtb_results f on f.room=h.room
        where h.event=cup.id and h.round=cup.phase order by f.room,f.player for update of f;
      if exists(select 1 from arcade_private.v84_event_heats h join arcade_private.v83_mtb_rooms r on r.id=h.room
        where h.event=cup.id and h.round=cup.phase and r.expires_at>stamp and (
          r.start_at is null or (r.start_at+interval '5 minutes'>stamp and exists(
            select 1 from arcade_private.v83_mtb_results f join arcade_private.v83_mtb_members m on m.room=f.room and m.player=f.player
            where f.room=r.id and f.score is null and not m.left_room
          ))
        )) then raise exception 'Wait for all heats to finish or time out.'; end if;
      if cup.phase='qualifier' then
        select array_agg(result.player order by result.score,result.finished_at,result.player) into riders from (
          select f.player,f.score,f.finished_at,row_number() over(partition by f.room order by f.score,f.finished_at,f.player) as position
          from arcade_private.v83_mtb_results f join arcade_private.v84_event_heats h on h.room=f.room
          where h.event=cup.id and h.round='qualifier' and f.score is not null
            and arcade_private.v84_can_enter_event(cup,f.player)
        ) result where result.position<=cup.advance_count;
        if coalesce(cardinality(riders),0)<2 then
          update arcade_private.v84_events e set phase='complete' where e.id=cup.id returning * into cup;
        else
          perform arcade_private.v84_open_heat(cup,'final',1,riders);
          update arcade_private.v84_events e set phase='final' where e.id=cup.id returning * into cup;
        end if;
      else
        insert into arcade_private.v84_trophies(event,player,title,track,score)
          select cup.id,f.player,cup.title,cup.track,f.score from arcade_private.v83_mtb_results f
          join arcade_private.v84_event_heats h on h.room=f.room
          where h.event=cup.id and h.round='final' and f.score is not null
            and f.score=(select min(x.score) from arcade_private.v83_mtb_results x where x.room=f.room)
          on conflict do nothing;
        update arcade_private.v84_events e set phase='complete' where e.id=cup.id returning * into cup;
      end if;
    end if;
  else
    raise exception 'Unknown tournament action.';
  end if;

  return jsonb_build_object('id',cup.id,'title',cup.title,'track',cup.track,'phase',cup.phase,
    'scheduled',cup.opens_at,'code',case when cup.organizer=who then cup.code end,
    'host',cup.organizer=who,'club',cup.club is not null,'capacity',cup.capacity,'qualifying',cup.advance_count,
    'mine',exists(select 1 from arcade_private.v84_event_entries m where m.event=cup.id and m.player=who),
    'entrants',(select coalesce(jsonb_agg(arcade_private.player_name(m.player) order by m.joined_at),'[]')
      from arcade_private.v84_event_entries m where m.event=cup.id and not arcade_private.v7_blocked(m.player,who)),
    'heats',(select coalesce(jsonb_agg(jsonb_build_object('number',h.number,'stage',h.round,'room',h.room,
      'results',(select coalesce(jsonb_agg(jsonb_build_object('name',arcade_private.player_name(m.player),'score',r.score,
        'mine',m.player=who) order by r.score nulls last,m.player),'[]')
        from arcade_private.v84_event_seats m left join arcade_private.v83_mtb_results r on r.room=m.room and r.player=m.player
        where m.room=h.room and not arcade_private.v7_blocked(m.player,who)))
      order by h.round desc,h.number),'[]') from arcade_private.v84_event_heats h where h.event=cup.id),
    'champions',(select coalesce(jsonb_agg(arcade_private.player_name(t.player)),'[]')
      from arcade_private.v84_trophies t where t.event=cup.id and not arcade_private.v7_blocked(t.player,who)));
end;
$$;

create function public.arcade_v84_club_board()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  who uuid := auth.uid();
  association uuid;
  boundary timestamptz := date_trunc('week',now() at time zone 'UTC') at time zone 'UTC';
begin
  perform arcade_private.require_username();
  select m.club into association from arcade_private.v8_club_members m where m.player=who;
  if association is null then raise exception 'Join a club to see its standings.'; end if;
  return (select jsonb_build_object('target',12,'progress',least(12,coalesce(sum(f.finishes),0)),
    'riders',coalesce(jsonb_agg(to_jsonb(f) order by f.finishes desc,f.rider),'[]')) from (
      select p.username as rider,count(r.ticket) as finishes
      from arcade_private.v8_club_members m join public.arcade_profiles p on p.id=m.player
      left join arcade_private.v83_mtb_results r on r.player=m.player and r.score is not null
        and r.finished_at>=greatest(boundary,m.joined_at)
      where m.club=association and coalesce(p.banned_until<=now(),true) and not arcade_private.v7_blocked(who,m.player)
      group by m.player,p.username
    ) f);
end;
$$;

create function public.arcade_v84_event_moderate(reference uuid)
returns void language plpgsql security definer set search_path='' as $$
declare
  who uuid := arcade_private.v81_require_owner();
  event arcade_private.v84_events;
begin
  update arcade_private.v84_events e set phase='cancelled' where e.id=reference and e.phase in ('signup','qualifier','final')
    returning * into event;
  if event.id is null then raise exception 'No active tournament found.'; end if;
  update arcade_private.v83_mtb_rooms r set expires_at=clock_timestamp() where exists(
    select 1 from arcade_private.v84_event_heats h where h.room=r.id and h.event=event.id);
  update arcade_private.v83_mtb_members m set left_room=true,ready=false,pose=null where exists(
    select 1 from arcade_private.v84_event_heats h where h.room=m.room and h.event=event.id);
  insert into arcade_private.v84_competitive_audit(actor,target,action,detail)
    values(who,event.title,'tournament-cancelled',event.id::text);
end;
$$;

create function public.arcade_v84_event_admin(search_term text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform arcade_private.v81_require_owner();
  if length(search_term)>80 then raise exception 'Tournament search is too long.'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(matches) order by matches.scheduled desc),'[]') from (
    select e.id,e.title,e.track,e.phase,e.opens_at as scheduled,arcade_private.player_name(e.organizer) as organizer
    from arcade_private.v84_events e where e.phase in ('signup','qualifier','final')
      and (nullif(btrim(search_term),'') is null or strpos(lower(concat_ws(' ',e.title,arcade_private.player_name(e.organizer))),lower(btrim(search_term)))>0)
    order by e.opens_at desc limit 30
  ) matches);
end;
$$;

create or replace function arcade_private.v83_appearance_owned(who uuid, item text)
returns boolean language sql stable set search_path='' as $$
  select exists (
    select 1 from arcade_private.v8_season_claims c
    join arcade_private.v8_season_rewards r on r.season=c.season and r.tier=c.tier
    where c.player=$1 and r.cosmetic=$2
  ) or (
    $2 in ('mtb-trail-circuit-badge','mtb-trail-guide-title','mtb-switchback-frame')
    and exists(select 1 from arcade_private.v7_rewards r where r.player=$1 and r.reward like 'mtb-live-weekly:%')
  ) or exists (
    select 1 from arcade_private.v84_season_claims a join arcade_private.v84_season_rewards r using(season,tier)
    where a.player=$1 and r.cosmetic=$2
  )
  or ($2='mtb-event-winner' and exists(select 1 from arcade_private.v84_trophies t where t.player=$1))
$$;

revoke all on function arcade_private.v84_can_enter_event(arcade_private.v84_events,uuid),
  arcade_private.v84_open_heat(arcade_private.v84_events,text,integer,uuid[]),
  public.arcade_v84_events(text,uuid,text,text,text,timestamptz,integer,integer,boolean,text),
  public.arcade_v84_event_moderate(uuid),public.arcade_v84_event_admin(text),public.arcade_v84_club_board() from public,anon,authenticated;
grant execute on function public.arcade_v84_events(text,uuid,text,text,text,timestamptz,integer,integer,boolean,text),
  public.arcade_v84_event_moderate(uuid),public.arcade_v84_event_admin(text),public.arcade_v84_club_board() to authenticated;
commit;
