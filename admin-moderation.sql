begin;
-- Apply once after the existing Stage 8 migrations.
alter table public.arcade_profiles add column if not exists pirate_token boolean not null default false,
 add column if not exists token_blacklisted boolean not null default false,
 add column if not exists banned_until timestamptz,
 add column if not exists ban_reason text not null default '',
 add column if not exists last_token_roll timestamptz;
create table if not exists public.arcade_admin_log (
 id bigint generated always as identity primary key, actor uuid not null, target uuid not null,
 action text not null, reason text not null, created_at timestamptz not null default now());
alter table public.arcade_admin_log enable row level security;
revoke all on public.arcade_admin_log from public,anon,authenticated;
create or replace function public.arcade_assert_active() returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 if exists(select 1 from public.arcade_profiles where id=auth.uid() and banned_until>now()) then raise exception 'This account is banned'; end if;
end;$$;
revoke all on function public.arcade_assert_active() from public,anon,authenticated;
create or replace function public.arcade_profile() returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.arcade_profiles;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 insert into public.arcade_profiles(id) values(auth.uid()) on conflict(id) do nothing;
 select * into p from public.arcade_profiles where id=auth.uid();
 return jsonb_build_object('code',p.code,'admin',p.admin,'pirate_token',p.pirate_token,'token_blacklisted',p.token_blacklisted,'banned',coalesce(p.banned_until>now(),false),'ban_reason',p.ban_reason);
end;$$;
create or replace function public.arcade_token_roll() returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.arcade_profiles; won boolean:=false;
begin
 perform public.arcade_assert_active();
 select * into p from public.arcade_profiles where id=auth.uid() for update;
 if not found then raise exception 'Create a profile first'; end if;
 if p.banned_until>now() then raise exception 'This account is banned'; end if;
 if not p.token_blacklisted and not p.pirate_token and (p.last_token_roll is null or p.last_token_roll <= clock_timestamp()-interval '1 second') then
  won := random()<1.0/137500;
  update public.arcade_profiles set last_token_roll=clock_timestamp(),pirate_token=won where id=p.id;
 end if;
 return jsonb_build_object('won',won,'pirate_token',p.pirate_token or won,'token_blacklisted',p.token_blacklisted);
end;$$;
create or replace function public.arcade_admin_player(recipient uuid, command text, reason text default '', days integer default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.arcade_profiles;
begin
 perform public.arcade_assert_active();
 if not exists(select 1 from public.arcade_profiles where id=auth.uid() and admin) then raise exception 'Admin access required'; end if;
 select * into p from public.arcade_profiles where code=recipient for update;
 if not found then raise exception 'Player code not found'; end if;
 if command not in ('inspect','give','remove','blacklist','unblacklist','ban','unban') or command is null then raise exception 'Unknown action'; end if;
 if command<>'inspect' and p.admin then raise exception 'Administrator accounts are protected; use the SQL editor'; end if;
 if command='give' then update public.arcade_profiles set pirate_token=true where id=p.id;
 elsif command='remove' then update public.arcade_profiles set pirate_token=false where id=p.id;
 elsif command='blacklist' then update public.arcade_profiles set token_blacklisted=true where id=p.id;
 elsif command='unblacklist' then update public.arcade_profiles set token_blacklisted=false where id=p.id;
 elsif command='ban' then
  if days is not null and days not between 1 and 365 then raise exception 'Choose 1–365 days or permanent'; end if;
  update public.arcade_profiles set banned_until=case when days is null then 'infinity'::timestamptz else now()+days*interval '1 day' end,ban_reason=left(coalesce(reason,''),250) where id=p.id;
 elsif command='unban' then update public.arcade_profiles set banned_until=null,ban_reason='' where id=p.id;
 end if;
 if command<>'inspect' then insert into public.arcade_admin_log(actor,target,action,reason) values(auth.uid(),p.id,command,left(coalesce(reason,''),250)); end if;
 select * into p from public.arcade_profiles where id=p.id;
 return jsonb_build_object('pirate_token',p.pirate_token,'token_blacklisted',p.token_blacklisted,'banned',coalesce(p.banned_until>now(),false),'ban_reason',p.ban_reason,'admin',p.admin);
end;$$;
revoke all on function public.arcade_token_roll(),public.arcade_admin_player(uuid,text,text,integer) from public,anon,authenticated;
grant execute on function public.arcade_token_roll(),public.arcade_admin_player(uuid,text,text,integer) to authenticated;

create or replace function public.arcade_inbox() returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.arcade_assert_active();
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'kind',g.kind,'amount',g.amount,'item',g.item) order by g.created_at) from public.arcade_gifts g where g.recipient_id=auth.uid()),'[]'::jsonb);
end;$$;

create or replace function public.arcade_send_gift(recipient uuid, gift_kind text, gift_amount integer, gift_item text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare target uuid; gid uuid;
begin
  perform public.arcade_assert_active();
  if auth.uid() is null or not exists(select 1 from public.arcade_profiles p where p.id=auth.uid() and p.admin) then raise exception 'Admin access required'; end if;
  select id into target from public.arcade_profiles where code=recipient and (banned_until is null or banned_until<=now());
  if target is null then raise exception 'Player code not found'; end if;
  if gift_kind='coins' then
    if gift_amount is null or gift_amount not between 1 and 10000 or gift_item is not null then raise exception 'Invalid coin gift'; end if;
  elsif gift_kind='item' then
    if gift_amount is not null or gift_item is null or gift_item not in ('ocean','forest','sunset','mono','gold','ice','violet','lime','captain','champion','rider','space','chestgold','chestice','chestviolet','chestgreen') then raise exception 'Invalid cosmetic gift'; end if;
  else raise exception 'Invalid gift type'; end if;
  insert into public.arcade_gifts(recipient_id,sender_id,kind,amount,item) values(target,auth.uid(),gift_kind,gift_amount,gift_item) returning id into gid;
  return jsonb_build_object('id',gid);
end;$$;

create or replace function public.arcade_rank_publish(game_id text, period text, week_start date, value integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare current_week date := date_trunc('week',now() at time zone 'UTC')::date;
        bucket date; lower_better boolean; uid uuid := auth.uid();
begin
  perform public.arcade_assert_active();
  if uid is null then raise exception 'Sign in required'; end if;
  if game_id is null or game_id not in ('moto','hoops','pirate','minigolf','dino','brickbreaker','pirateCollection','raredive','geoguess','higherlower','driftmasters','mtbrider','cubejump','chess','pirate-practice','snake','tetris','flappy','pong','g2048','memory','maze') then raise exception 'Unknown game'; end if;
  if period is null or period not in ('weekly','all') then raise exception 'Unknown period'; end if;
  if period='weekly' and week_start is distinct from current_week then raise exception 'Week changed. Refresh the scoreboard.'; end if;
  bucket := case when period='weekly' then current_week else date '1970-01-01' end;
  lower_better := game_id in ('memory','minigolf','maze');
  if value is null or value not between 0 and 1000000000 or (lower_better and value=0) then raise exception 'Invalid score'; end if;
  if (game_id='cubejump' and value>100) or (game_id='mtbrider' and value>1000) or (game_id='geoguess' and value>10) or (game_id='pirateCollection' and value>2) or (game_id='pirate-practice' and value>22) then raise exception 'Score exceeds game limit'; end if;
  insert into public.arcade_profiles(id) values(uid) on conflict(id) do nothing;
  insert into public.arcade_ranks as existing(player_id,game,period_start,score) values(uid,game_id,bucket,value)
  on conflict(player_id,game,period_start) do update set score=excluded.score,updated_at=now()
  where (lower_better and excluded.score<existing.score) or (not lower_better and excluded.score>existing.score);
  return jsonb_build_object('ok',true);
end;$$;

create or replace function public.arcade_rank_list(game_id text, period text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare bucket date; lower_better boolean;
begin
  perform public.arcade_assert_active();
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  if period is null or period not in ('weekly','all') then raise exception 'Unknown period'; end if;
  bucket:=case when period='weekly' then date_trunc('week',now() at time zone 'UTC')::date else date '1970-01-01' end;
  lower_better:=game_id in ('memory','minigolf','maze');
  return coalesce((select jsonb_agg(jsonb_build_object('alias',q.alias,'score',q.score) order by q.sortscore,q.updated_at,q.alias) from (
    select 'Player-'||upper(substr(md5(r.player_id::text),1,10)) as alias,r.score,r.updated_at,
           case when lower_better then r.score else -r.score end as sortscore
    from public.arcade_ranks r where not exists(select 1 from public.arcade_profiles p where p.id=r.player_id and p.banned_until>now()) and r.game=game_id and r.period_start=bucket
    order by sortscore,r.updated_at,alias limit 50
  ) q),'[]'::jsonb);
end;$$;

create or replace function public.arcade_webgl_room(
  action text, room_code text default null, payload jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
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
    if r.host = who then seat := 0;
    elsif r.guest = who then seat := 1;
    elsif action = 'join' and r.phase = 'lobby' and r.guest is null
          and r.host_seen >= ts - interval '2 minutes' then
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
        r.phase := 'closed';
        r.guest_input := null;
      elsif action in ('ready', 'join') then
        if action = 'ready' and r.phase in ('lobby', 'result') then
          if jsonb_typeof(payload -> 'ready') is distinct from 'boolean' then raise exception 'Invalid ready status'; end if;
          if seat = 0 then r.host_ready := (payload ->> 'ready')::boolean;
          else r.guest_ready := (payload ->> 'ready')::boolean;
          end if;
        end if;
        if r.phase in ('lobby', 'result') and r.host_ready and r.guest_ready and r.guest is not null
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
        if r.phase in ('lobby', 'result') and r.host_ready and r.guest_ready and r.guest is not null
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
      jsonb_build_object('name', 'Player-' || upper(substr(md5(r.host::text), 1, 10)), 'ready', r.host_ready),
      case when r.guest is not null then jsonb_build_object(
        'name', 'Player-' || upper(substr(md5(r.guest::text), 1, 10)), 'ready', r.guest_ready) end
    ),
    'input', case when seat = 0 and since_peer < 5 then r.guest_input end,
    'frame', case when r.frame_rev <> seen_frame and not (seat = 0 and action = 'sync' and payload ? 'frame') then r.frame end,
    'world', case when r.world_rev <> seen_world and not (seat = 0 and action = 'sync' and payload ? 'world') then r.world end
  ));
end;
$$;

commit;
