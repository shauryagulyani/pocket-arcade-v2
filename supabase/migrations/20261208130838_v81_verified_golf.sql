begin;

alter table arcade_private.v81_golf_rooms add column verified boolean not null default false;

create type arcade_private.v81_golf_ball as (x double precision, y double precision, vx double precision, vy double precision);

create function arcade_private.v81_golf_contains(x double precision, y double precision, rect double precision[])
returns boolean language sql immutable strict set search_path='' as $$
  select x between rect[1] and rect[1]+rect[3] and y between rect[2] and rect[2]+rect[4]
$$;

create function arcade_private.v81_golf_reflect(ball arcade_private.v81_golf_ball,
  nx double precision, ny double precision, bounce double precision)
returns arcade_private.v81_golf_ball language plpgsql immutable strict set search_path='' as $$
declare component double precision := ball.vx*nx+ball.vy*ny;
begin
  if component<0 then
    ball.vx:=ball.vx-(1+bounce)*component*nx;
    ball.vy:=ball.vy-(1+bounce)*component*ny;
  end if;
  return ball;
end;
$$;

create function arcade_private.v81_golf_vectors(body jsonb)
returns double precision[][] language sql immutable set search_path='' as $$
  select array(select array(select value::double precision from jsonb_array_elements_text(vector_json))
    from jsonb_array_elements(coalesce(body,'[]')) entries(vector_json))
$$;

-- Course geometry and tick rate for verification version 1 must match the client.
create function arcade_private.v81_golf_course(course_number integer,hole_number integer)
returns jsonb language sql immutable strict set search_path='' as $$
  select $courses$[
  [
    {"captureSpeed":5,"tee":[2,6],"cup":[15,6],"walls":[]},
    {"tee":[2,6],"cup":[15,6],"walls":[[8,3,1,6]],"sand":[[5,8,5,2]]},
    {"tee":[2,9],"cup":[15,3],"walls":[[5,2,1,6],[11,5,1,5]],"sand":[[6,2,4,3]]},
    {"tee":[2,6],"cup":[15,6],"walls":[[7,2,4,2],[7,8,4,2]],"ramps":[[8,4,4,4,1,0]]},
    {"tee":[2,3],"cup":[15,9],"walls":[[6,2,1,6],[11,4,1,6]],"sand":[[7,8,3,2]],"ramps":[[12,7,2,3,1,0]]},
    {"tee":[2,6],"cup":[15,6],"walls":[[5,2,1,3],[12,7,1,3]],"water":[[8,1,2,10]],"bridges":[[8,4,2,4,0,2,6]]}
  ],
  [
    {"tee":[3,9],"cup":[14,3],"walls":[],"sand":[[5,3,7,5]]},
    {"tee":[3,9],"cup":[15,2],"walls":[[5,2,1,6],[12,4,1,6]],"ramps":[[7,5,3,2,0,-1]]},
    {"tee":[2,6],"cup":[15,6],"walls":[[6,2,1,3],[11,7,1,3]],"water":[[8,1,2,10]],"bridges":[[8,4,2,4,0,0,1]]},
    {"tee":[2,6],"cup":[15,6],"walls":[[8,2,2,2],[8,8,2,2]],"spinners":[[9,6,2,1.05]]},
    {"tee":[2,8],"cup":[15,3],"walls":[[5,2,1,5],[12,5,1,5]],"water":[[8,1,2,10]],"bridges":[[8,4,2,4,0,2.1,7]],"sand":[[12,2,3,2]]},
    {"tee":[2,3],"cup":[15,9],"walls":[[5,4,1,6],[12,2,1,6]],"spinners":[[9,6,1.5,0.8]],"ramps":[[7,2,4,2,1,0],[7,8,4,2,1,0]]}
  ],
  [
    {"tee":[2,7],"cup":[15,4],"walls":[[6,8,5,1]],"ramps":[[6,4,4,3,1,0]]},
    {"tee":[2,9],"cup":[15,3],"walls":[[6,2,1,5],[11,5,1,5]],"sand":[[6,7,5,3]]},
    {"tee":[2,6],"cup":[15,6],"walls":[[6,4,1,4],[11,4,1,4]],"water":[[8,3,2,6]],"sand":[[4,1,10,2]]},
    {"tee":[3,2],"cup":[14,10],"walls":[[6,5,1,5],[11,2,1,5]],"spinners":[[9,5,1.6,-1.2]],"ramps":[[7,7,3,3,1,0]]},
    {"tee":[2,9],"cup":[15,3],"walls":[[5,2,1,5],[12,5,1,5]],"water":[[8,1,2,10]],"bridges":[[8,4,2,4,0,2.2,7]],"ramps":[[6,7,2,3,1,0]]},
    {"tee":[2,6],"cup":[15,6],"walls":[[5,5,1,5],[12,2,1,5]],"spinners":[[9,6,1.7,1.25]],"sand":[[6,2,5,2],[6,8,5,2]]}
  ]
]$courses$::jsonb->course_number->hole_number
$$;

create function arcade_private.v81_golf_strokes(course_number integer,hole_number integer,shots jsonb)
returns integer language plpgsql immutable set search_path='' as $$
declare
  course jsonb := arcade_private.v81_golf_course(course_number,hole_number);
  radius constant double precision := .15;
  dt constant double precision := 1.0::double precision/120;
  walls double precision[][] := arcade_private.v81_golf_vectors(course->'walls');
  sand double precision[][] := arcade_private.v81_golf_vectors(course->'sand');
  ramps double precision[][] := arcade_private.v81_golf_vectors(course->'ramps');
  water double precision[][] := arcade_private.v81_golf_vectors(course->'water');
  bridges double precision[][] := arcade_private.v81_golf_vectors(course->'bridges');
  spinners double precision[][] := arcade_private.v81_golf_vectors(course->'spinners');
  capture_speed double precision := coalesce((course->>'captureSpeed')::double precision,3);
  cup_x double precision := (course#>>'{cup,0}')::double precision;
  cup_y double precision := (course#>>'{cup,1}')::double precision;
  ball arcade_private.v81_golf_ball := row((course#>>'{tee,0}')::double precision,
    (course#>>'{tee,1}')::double precision,0,0);
  shot jsonb;
  vector double precision[];
  active_bridge double precision[];
  time double precision;
  dx double precision;
  dy double precision;
  gap double precision;
  ax double precision;
  ay double precision;
  point double precision;
  push double precision;
  nx double precision;
  ny double precision;
  depths double precision[];
  side integer;
  drag double precision;
  velocity double precision;
  safe_surface boolean;
  start_x double precision;
  start_y double precision;
  tick integer := 0;
  start_tick integer;
  end_tick integer;
  angle double precision;
  power integer;
  strokes integer := 0;
  sunk boolean := false;
begin
  if course is null or jsonb_typeof(shots) is distinct from 'array' or octet_length(shots::text)>1200
    or jsonb_array_length(shots) not between 1 and 12 then raise exception 'Invalid shot record.'; end if;
  for shot in select value from jsonb_array_elements(shots) loop
    if sunk or strokes>=12 or jsonb_typeof(shot) is distinct from 'array' or jsonb_array_length(shot)<>3
      or jsonb_typeof(shot->0) is distinct from 'number' or jsonb_typeof(shot->1) is distinct from 'number'
      or jsonb_typeof(shot->2) is distinct from 'number' or (shot->>0) !~ '^[0-9]{1,6}$'
      or (shot->>1) !~ '^-?[0-9]{1,7}$' or (shot->>2) !~ '^[0-9]{1,3}$' then
      raise exception 'Invalid shot record.';
    end if;
    start_tick:=(shot->>0)::integer;
    angle:=(shot->>1)::double precision / 1000000;
    power:=(shot->>2)::integer;
    if start_tick<tick or start_tick>864000 or abs(angle)>3.141593 or power not between 5 and 100 then
      raise exception 'Invalid shot record.';
    end if;
    strokes:=strokes+1;
    start_x:=ball.x;
    start_y:=ball.y;
    velocity:=greatest(1.2,power*.23);
    ball.vx:=cos(angle)*velocity;
    ball.vy:=sin(angle)*velocity;
    end_tick:=start_tick+3600;
    tick:=start_tick;
    while tick<end_tick loop
      tick:=tick+1;
      time:=tick*dt;
      ball.x:=ball.x+ball.vx*dt;
      ball.y:=ball.y+ball.vy*dt;
      if ball.x<1+radius or ball.x>17-radius then
        ball.x:=greatest(1+radius,least(17-radius,ball.x));
        ball.vx:=ball.vx*-.72;
      end if;
      if ball.y<1+radius or ball.y>11-radius then
        ball.y:=greatest(1+radius,least(11-radius,ball.y));
        ball.vy:=ball.vy*-.72;
      end if;
      if cardinality(walls)>0 then
        foreach vector slice 1 in array walls loop
          dx:=ball.x-greatest(vector[1],least(ball.x,vector[1]+vector[3]));
          dy:=ball.y-greatest(vector[2],least(ball.y,vector[2]+vector[4]));
          gap:=sqrt(dx*dx+dy*dy);
          if gap>=radius then continue; end if;
          if gap<.00001 then
            depths:=array[ball.x-vector[1],vector[1]+vector[3]-ball.x,ball.y-vector[2],vector[2]+vector[4]-ball.y];
            side:=1;
            for candidate in 2..4 loop
              if depths[candidate]<depths[side] then side:=candidate; end if;
            end loop;
            nx:=(array[-1,1,0,0])[side];
            ny:=(array[0,0,-1,1])[side];
            ball.x:=ball.x+nx*(depths[side]+radius);
            ball.y:=ball.y+ny*(depths[side]+radius);
          else
            nx:=dx/gap;
            ny:=dy/gap;
            ball.x:=ball.x+nx*(radius-gap);
            ball.y:=ball.y+ny*(radius-gap);
          end if;
          ball:=arcade_private.v81_golf_reflect(ball,nx,ny,.69);
        end loop;
      end if;
      if cardinality(spinners)>0 then
        foreach vector slice 1 in array spinners loop
          ax:=cos(time*vector[4]);
          ay:=sin(time*vector[4]);
          point:=greatest(-vector[3],least(vector[3],(ball.x-vector[1])*ax+(ball.y-vector[2])*ay));
          dx:=ball.x-vector[1]-ax*point;
          dy:=ball.y-vector[2]-ay*point;
          gap:=sqrt(dx*dx+dy*dy);
          if gap>=radius+.11 then continue; end if;
          nx:=case when gap>.00001 then dx/gap else -ay end;
          ny:=case when gap>.00001 then dy/gap else ax end;
          ball.x:=ball.x+nx*(radius+.11-gap);
          ball.y:=ball.y+ny*(radius+.11-gap);
          ball:=arcade_private.v81_golf_reflect(ball,nx,ny,.8);
          push:=least(3,abs(vector[4]*point));
          ball.vx:=ball.vx+nx*push;
          ball.vy:=ball.vy+ny*push;
        end loop;
      end if;

      safe_surface:=true;
      if cardinality(water)>0 then
        foreach vector slice 1 in array water loop
          if arcade_private.v81_golf_contains(ball.x,ball.y,vector) then safe_surface:=false; exit; end if;
        end loop;
      end if;
      if not safe_surface and cardinality(bridges)>0 then
        foreach vector slice 1 in array bridges loop
          point:=sin(time*pi()*2/vector[7]);
          active_bridge:=array[vector[1]+vector[5]*point,vector[2]+vector[6]*point,vector[3],vector[4]];
          if arcade_private.v81_golf_contains(ball.x,ball.y,active_bridge) then safe_surface:=true; exit; end if;
        end loop;
      end if;
      if not safe_surface then
        ball.x:=start_x;
        ball.y:=start_y;
        strokes:=strokes+1;
        exit;
      end if;

      drag:=exp(-1.12*dt);
      if cardinality(sand)>0 then
        foreach vector slice 1 in array sand loop
          if arcade_private.v81_golf_contains(ball.x,ball.y,vector) then drag:=exp(-2.6*dt); exit; end if;
        end loop;
      end if;
      ball.vx:=ball.vx*drag;
      ball.vy:=ball.vy*drag;
      if cardinality(ramps)>0 then
        foreach vector slice 1 in array ramps loop
          if arcade_private.v81_golf_contains(ball.x,ball.y,vector) and ball.vx*ball.vx+ball.vy*ball.vy>.18^2 then
            ball.vx:=ball.vx+vector[5]*1.35*dt;
            ball.vy:=ball.vy+vector[6]*1.35*dt;
          end if;
        end loop;
      end if;
      velocity:=sqrt(ball.vx*ball.vx+ball.vy*ball.vy);
      dx:=ball.x-cup_x;
      dy:=ball.y-cup_y;
      if (dx*dx+dy*dy<.27^2 and velocity<3) or (dx*dx+dy*dy<.16^2 and velocity<capture_speed) then
        sunk:=true;
        exit;
      end if;
      if velocity<.1 then exit; end if;
    end loop;
  end loop;
  if not sunk and strokes<12 then raise exception 'Finish the hole before posting the turn.'; end if;
  return least(12,strokes);
end;
$$;

revoke all on function arcade_private.v81_golf_contains(double precision,double precision,double precision[]),
  arcade_private.v81_golf_reflect(arcade_private.v81_golf_ball,double precision,double precision,double precision),
  arcade_private.v81_golf_vectors(jsonb),arcade_private.v81_golf_course(integer,integer),
  arcade_private.v81_golf_strokes(integer,integer,jsonb) from public,anon,authenticated;

create function arcade_private.v81_golf_room(
  action text, room_id uuid, friend_ref uuid, course_index integer, hole_count integer, ready_state boolean,
  turn_revision integer, strokes integer, shots jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  game arcade_private.v81_golf_rooms;
  player_seat arcade_private.v81_golf_players;
  guest uuid;
  next_seat smallint;
  verified_strokes integer;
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
        select g.id,g.course,g.phase,g.verified,g.created_at,p.joined,h.username as host
        from arcade_private.v81_golf_players p join arcade_private.v81_golf_rooms g on g.id=p.room
        join public.arcade_profiles h on h.id=g.host
        where p.player=who and g.expires_at>now() and g.phase<>'closed' and coalesce(h.banned_until<=now(),true)
          and not arcade_private.v7_blocked(who,g.host)
        order by g.created_at desc limit 20
      ) r));
  end if;
  if action in ('create','create-verified') then
    if course_index is null or course_index not between 0 and 2 or hole_count is null or hole_count not in (1,6) then
      raise exception 'Choose a course and round length.';
    end if;
    perform arcade_private.v7_lock_players(who,who);
    perform arcade_private.v7_social_limit(who,'v81-golf-create',12);
    delete from arcade_private.v81_golf_rooms r where r.host=who and r.expires_at<=now();
    if exists(select 1 from arcade_private.v81_golf_rooms r where r.host=who and r.phase in ('lobby','play')) then
      raise exception 'Close your active golf room before starting another.';
    end if;
    insert into arcade_private.v81_golf_rooms(host,course,holes,verified) values(who,course_index,hole_count,action='create-verified') returning * into game;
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
      if game.verified then
        if shots is null then raise exception 'A verified golf turn requires its shot record.'; end if;
        verified_strokes:=arcade_private.v81_golf_strokes(game.course,game.hole,shots);
      else
        if shots is not null or strokes is null or strokes not between 1 and 12 then
          raise exception 'Enter a score from 1 to 12 strokes.';
        end if;
        verified_strokes:=strokes;
      end if;
      insert into arcade_private.v81_golf_cards(room,player,hole,strokes) values(game.id,who,game.hole,verified_strokes);
      select min(p.seat) into next_seat from arcade_private.v81_golf_players p where p.room=game.id and p.seat>game.seat and p.joined;
      update arcade_private.v81_golf_rooms r set seat=coalesce(next_seat,1),
        hole=r.hole+case when next_seat is null then 1 else 0 end,
        phase=case when next_seat is null and r.hole+1=r.holes then 'finished' else 'play' end,
        revision=r.revision+1 where r.id=game.id returning * into game;
    elsif action is distinct from 'get' then raise exception 'Unknown golf room action.';
    end if;
  end if;

  return jsonb_build_object('id',game.id,'course',game.course,'holes',game.holes,'hole',game.hole,'seat',game.seat,
    'phase',game.phase,'verified',game.verified,'revision',game.revision,'host',game.host=who,
    'players',(select coalesce(jsonb_agg(jsonb_build_object('seat',p.seat,'name',u.username,'mine',p.player=who,
      'joined',p.joined,'ready',p.ready,'scores',(select coalesce(jsonb_agg(c.strokes order by c.hole),'[]')
      from arcade_private.v81_golf_cards c where c.room=game.id and c.player=p.player)) order by p.seat),'[]')
      from arcade_private.v81_golf_players p join public.arcade_profiles u on u.id=p.player where p.room=game.id));
end;
$$;
revoke all on function arcade_private.v81_golf_room(text,uuid,uuid,integer,integer,boolean,integer,integer,jsonb)
  from public,anon,authenticated;

create or replace function public.arcade_v81_golf(
  action text default 'list', room_id uuid default null, friend_ref uuid default null,
  course_index integer default null, hole_count integer default null, ready_state boolean default null,
  turn_revision integer default null, strokes integer default null
) returns jsonb language sql security definer set search_path='' as $$
  select arcade_private.v81_golf_room(action,room_id,friend_ref,course_index,hole_count,ready_state,turn_revision,strokes,null)
$$;

create function public.arcade_v81_golf_score(room_id uuid, turn_revision integer, shots jsonb)
returns jsonb language sql security definer set search_path='' as $$
  select arcade_private.v81_golf_room('score',room_id,null,null,null,null,turn_revision,null,shots)
$$;
revoke all on function public.arcade_v81_golf_score(uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function public.arcade_v81_golf_score(uuid,integer,jsonb) to authenticated;

commit;
