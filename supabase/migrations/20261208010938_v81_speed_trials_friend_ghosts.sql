begin;
create table if not exists arcade_private.v81_speed_ghosts (
  id uuid primary key default gen_random_uuid(),
  author uuid not null references public.arcade_profiles(id) on delete cascade,
  recipient uuid not null references public.arcade_profiles(id) on delete cascade,
  friendship uuid not null references arcade_private.friendships(reference) on delete cascade,
  track text not null check(track in ('harbour','orchard','mesa','ridge','night')),
  recording jsonb not null check(octet_length(recording::text)<=95000),
  updated_at timestamptz not null default now(),
  unique(author,recipient,track),
  check(author<>recipient)
);
create index if not exists v81_speed_ghost_recipient on arcade_private.v81_speed_ghosts(recipient,track,updated_at desc);
create index if not exists v81_speed_ghost_friendship on arcade_private.v81_speed_ghosts(friendship);
alter table arcade_private.v81_speed_ghosts enable row level security;
revoke all on arcade_private.v81_speed_ghosts from public,anon,authenticated;

create or replace function arcade_private.v81_validate_speed_ghost(track_id text, recording jsonb)
returns void language plpgsql immutable set search_path = '' as $$
declare
  length_m numeric;
  top_speed numeric;
  gates integer;
  duration numeric;
  item jsonb;
  frame_time numeric;
  last_time numeric;
  frame_distance numeric;
  last_distance numeric;
  offset_m numeric;
  frame_count integer;
begin
  select t.length_m,t.top_speed,t.gates into length_m,top_speed,gates from (values
    ('harbour',390.932,47,5),('orchard',480.807,50,5),('mesa',551.879,53,5),
    ('ridge',1039.392,54,10),('night',1405.571,57,10)) t(track,length_m,top_speed,gates) where t.track=track_id;
  if length_m is null or jsonb_typeof(recording) is distinct from 'object' or octet_length(recording::text)>95000
    or (recording-array['version','track','time','frames','splits'])<>'{}' or recording->'version' is distinct from '1'
    or recording->>'track' is distinct from track_id or jsonb_typeof(recording->'time') is distinct from 'number'
    or jsonb_typeof(recording->'frames') is distinct from 'array' or jsonb_typeof(recording->'splits') is distinct from 'array' then
    raise exception 'This recording uses an unsupported track or format.';
  end if;
  duration:=(recording->>'time')::numeric;
  frame_count:=jsonb_array_length(recording->'frames');
  if duration<length_m/top_speed or duration>400 or frame_count not between 2 and 3000
    or jsonb_array_length(recording->'splits')<>gates then raise exception 'This recording is incomplete.'; end if;
  last_time:=0;
  for item in select value from jsonb_array_elements(recording->'splits') loop
    if jsonb_typeof(item)<>'number' then raise exception 'Invalid ghost split.'; end if;
    frame_time:=(item#>>'{}')::numeric;
    if frame_time<=last_time or frame_time>duration then raise exception 'Invalid ghost split.'; end if;
    last_time:=frame_time;
  end loop;
  if abs(last_time-duration)>.002 then raise exception 'This ghost did not finish the track.'; end if;
  last_time:=0;last_distance:=0;
  if recording->'frames'->0 is distinct from '[0,0,0]' then raise exception 'Invalid starting position.'; end if;
  for item in select value from jsonb_array_elements(recording->'frames') loop
    if jsonb_typeof(item)<>'array' then raise exception 'Invalid ghost sample.'; end if;
    if jsonb_array_length(item)<>3 or jsonb_typeof(item->0)<>'number' or jsonb_typeof(item->1)<>'number'
      or jsonb_typeof(item->2)<>'number' then raise exception 'Invalid ghost sample.'; end if;
    frame_time:=(item->>0)::numeric;frame_distance:=(item->>1)::numeric;offset_m:=(item->>2)::numeric;
    if frame_time<last_time or frame_time>duration or frame_distance<0 or frame_distance>length_m+.02 or abs(offset_m)>13
      or (frame_time-last_time<.8 and (frame_distance<last_distance-.02
          or frame_distance-last_distance>(frame_time-last_time)*top_speed+.15)) then raise exception 'Invalid ghost trajectory.'; end if;
    last_time:=frame_time;last_distance:=frame_distance;
  end loop;
  if abs(last_distance-length_m)>.02 or abs(last_time-duration)>.002 then raise exception 'This ghost did not finish the track.'; end if;
end;
$$;

create or replace function public.arcade_v81_speed_ghosts(
  action text default 'list', track_id text default null, reference uuid default null, recording jsonb default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  friend uuid;
  share arcade_private.v81_speed_ghosts;
begin
  perform arcade_private.require_username();
  if track_id is null or track_id not in ('harbour','orchard','mesa','ridge','night') then raise exception 'Choose a Speed Trials circuit.'; end if;
  if action='list' then
    return (with friends as (
      select f.reference,p.id,p.username from arcade_private.friendships f
      join public.arcade_profiles p on p.id=case when f.player_a=who then f.player_b else f.player_a end
      where f.accepted and who in (f.player_a,f.player_b) and p.username is not null and coalesce(p.banned_until<=now(),true)
        and not arcade_private.v7_blocked(who,p.id)
    ), visible as (
      select s.id,f.username,s.author=who as sent,s.recording->'time' as seconds,s.updated_at
      from arcade_private.v81_speed_ghosts s join friends f on f.reference=s.friendship
      where s.track=track_id and who in (s.author,s.recipient)
      order by s.updated_at desc limit 60
    ) select jsonb_build_object(
      'friends',(select coalesce(jsonb_agg(jsonb_build_object('id',f.reference,'name',f.username) order by f.username),'[]') from friends f),
      'shares',(select coalesce(jsonb_agg(to_jsonb(v) order by v.updated_at desc),'[]') from visible v)));
  elsif action='share' then
    select case when f.player_a=who then f.player_b else f.player_a end into friend
      from arcade_private.friendships f where f.reference=$3 and f.accepted and who in (f.player_a,f.player_b);
    if friend is null then raise exception 'Choose an available friend.'; end if;
    perform arcade_private.v7_lock_players(who,friend);
    if not arcade_private.are_friends(who,friend) or arcade_private.v7_blocked(who,friend)
      or exists(select 1 from public.arcade_profiles p where p.id=friend and p.banned_until>now()) then
      raise exception 'Choose an available friend.';
    end if;
    perform arcade_private.v81_validate_speed_ghost(track_id,recording);
    select * into share from arcade_private.v81_speed_ghosts s where s.author=who and s.recipient=friend and s.track=track_id;
    if share.recording=recording then return jsonb_build_object('id',share.id); end if;
    if share.id is null and (select count(*) from arcade_private.v81_speed_ghosts s where s.author=who)>=30 then
      raise exception 'Revoke an older ghost share first.';
    end if;
    perform arcade_private.v7_social_limit(who,'speed-ghost',12);
    insert into arcade_private.v81_speed_ghosts(author,recipient,friendship,track,recording)
      values(who,friend,reference,track_id,recording)
      on conflict(author,recipient,track) do update set recording=excluded.recording,updated_at=now()
      returning * into share;
    return jsonb_build_object('id',share.id);
  elsif action in ('load','remove') then
    select * into share from arcade_private.v81_speed_ghosts s where s.id=$3 and s.track=track_id and who in (s.author,s.recipient);
    if not found then raise exception 'Ghost unavailable.'; end if;
    if action='remove' then
      delete from arcade_private.v81_speed_ghosts s where s.id=share.id;
      return jsonb_build_object('removed',true);
    end if;
    friend:=case when share.author=who then share.recipient else share.author end;
    if arcade_private.v7_blocked(who,friend) or not arcade_private.are_friends(who,friend)
      or exists(select 1 from public.arcade_profiles p where p.id=friend and p.banned_until>now()) then raise exception 'Ghost unavailable.'; end if;
    return share.recording;
  end if;
  raise exception 'Unknown ghost action.';
end;
$$;

revoke all on function arcade_private.v81_validate_speed_ghost(text,jsonb),public.arcade_v81_speed_ghosts(text,text,uuid,jsonb)
  from public,anon,authenticated;
grant execute on function public.arcade_v81_speed_ghosts(text,text,uuid,jsonb) to authenticated;
commit;
