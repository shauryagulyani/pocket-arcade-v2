begin;

create table if not exists arcade_private.v82_mtb_challenges (
  id uuid primary key default gen_random_uuid(),
  host uuid not null references public.arcade_profiles(id) on delete cascade,
  guest uuid not null references public.arcade_profiles(id) on delete cascade,
  track text not null,
  bike text not null,
  status text not null default 'pending' check(status in ('pending','accepted','cancelled')),
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default clock_timestamp()+interval '7 days',
  check(host<>guest)
);
create table if not exists arcade_private.v82_mtb_runs (
  id uuid primary key default gen_random_uuid(),
  player uuid not null references public.arcade_profiles(id) on delete cascade,
  track text not null,
  bike text not null,
  challenge uuid references arcade_private.v82_mtb_challenges(id) on delete cascade,
  started_at timestamptz not null default clock_timestamp(),
  lease_until timestamptz,
  lease_id uuid,
  score integer check(score between 26000 and 255000),
  finished_at timestamptz,
  ghost jsonb check(octet_length(ghost::text)<=115000)
);
create index if not exists v82_mtb_runs_player on arcade_private.v82_mtb_runs(player,started_at desc);
create index if not exists v82_mtb_ranking on arcade_private.v82_mtb_runs(track,bike,score,finished_at)
  where score is not null and challenge is null;
create index if not exists v82_mtb_challenge_results on arcade_private.v82_mtb_runs(challenge,player,score)
  where score is not null and challenge is not null;
create index if not exists v82_mtb_challenges_host on arcade_private.v82_mtb_challenges(host,created_at desc);
create index if not exists v82_mtb_challenges_guest on arcade_private.v82_mtb_challenges(guest,created_at desc);
alter table arcade_private.v82_mtb_runs enable row level security;
alter table arcade_private.v82_mtb_challenges enable row level security;
revoke all on arcade_private.v82_mtb_runs,arcade_private.v82_mtb_challenges from public,anon,authenticated;

create or replace function arcade_private.v82_mtb_available(event arcade_private.v82_mtb_challenges,who uuid)
returns boolean language sql stable set search_path='' as $$
  select who in (event.host,event.guest) and event.status<>'cancelled' and event.expires_at>now()
    and arcade_private.are_friends(event.host,event.guest)
    and not arcade_private.v7_blocked(event.host,event.guest)
    and not exists(select 1 from public.arcade_profiles p where p.id in (event.host,event.guest) and p.banned_until>now())
$$;

create or replace function public.arcade_v82_mtb(
  action text, course text default null, bike_id text default null, reference uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  who uuid := auth.uid();
  event arcade_private.v82_mtb_challenges;
  attempt arcade_private.v82_mtb_runs;
  friend uuid;
  week timestamptz := date_trunc('week',now() at time zone 'UTC') at time zone 'UTC';
begin
  perform arcade_private.require_username();
  if action in ('issue','weekly','all','invite') and (
    course is null or course not in ('pinewood','redstone','adelaide','frozen','gravity','midnight')
    or bike_id is null or bike_id not in ('hardtail','trail','sprint','enduro','downhill')
  ) then raise exception 'Choose a race trail and bike.'; end if;

  if action='invite' then
    select case when f.player_a=who then f.player_b else f.player_a end into friend
      from arcade_private.friendships f where f.reference=$4 and f.accepted and who in (f.player_a,f.player_b);
    if friend is null then raise exception 'Choose an available friend.'; end if;
    perform arcade_private.v7_lock_players(who,friend);
    if not arcade_private.are_friends(who,friend) or arcade_private.v7_blocked(who,friend)
      or exists(select 1 from public.arcade_profiles p where p.id=friend and p.banned_until>now()) then
      raise exception 'Choose an available friend.';
    end if;
    select * into event from arcade_private.v82_mtb_challenges c
      where c.host=who and c.guest=friend and c.track=course and c.bike=bike_id and c.status='pending' and c.expires_at>now()
      order by c.created_at desc limit 1;
    if found then return jsonb_build_object('id',event.id); end if;
    if not arcade_private.v82_take_budget(who,'mtb-invite',6,interval '1 hour') then
      raise exception 'Too many race invites. Try again later.';
    end if;
    insert into arcade_private.v82_mtb_challenges(host,guest,track,bike) values(who,friend,course,bike_id) returning * into event;
    return jsonb_build_object('id',event.id);
  elsif action='challenges' then
    return (select coalesce(jsonb_agg(to_jsonb(entry) order by entry.created_at desc),'[]') from (
      select c.id,c.track,c.bike,c.status,c.created_at,c.expires_at,c.host=who as "host",
        arcade_private.player_name(case when c.host=who then c.guest else c.host end) as "friend",
        (select min(r.score) from arcade_private.v82_mtb_runs r where r.challenge=c.id and r.player=who) as "mine",
        (select min(r.score) from arcade_private.v82_mtb_runs r where r.challenge=c.id and r.player<>who) as "theirs",
        (select r.id from arcade_private.v82_mtb_runs r where r.challenge=c.id and r.player<>who and r.ghost is not null
          order by r.score,r.finished_at limit 1) as "ghost"
      from arcade_private.v82_mtb_challenges c
      where who in (c.host,c.guest) and arcade_private.v82_mtb_available(c,who)
      order by c.created_at desc limit 30
    ) entry);
  elsif action in ('accept','cancel') then
    select * into event from arcade_private.v82_mtb_challenges c where c.id=$4 for update;
    if not found or not coalesce(arcade_private.v82_mtb_available(event,who),false) then raise exception 'Race unavailable.'; end if;
    if action='accept' and (who<>event.guest or event.status<>'pending') then raise exception 'Race unavailable.'; end if;
    update arcade_private.v82_mtb_challenges c set status=case when action='accept' then 'accepted' else 'cancelled' end where c.id=event.id;
    return jsonb_build_object('ok',true);
  elsif action='issue' then
    if reference is not null then
      select * into event from arcade_private.v82_mtb_challenges c where c.id=$4;
      if not found or event.status<>'accepted' or event.track<>course or event.bike<>bike_id
        or not coalesce(arcade_private.v82_mtb_available(event,who),false) then raise exception 'Race unavailable.'; end if;
    end if;
    if not arcade_private.v82_take_budget(who,'mtb-ticket',9,interval '15 minutes') then
      raise exception 'Too many race starts. Try again later.';
    end if;
    delete from arcade_private.v82_mtb_runs r where r.player=who and r.score is null
      and r.started_at<clock_timestamp()-interval '1 day';
    insert into arcade_private.v82_mtb_runs(player,track,bike,challenge) values(who,course,bike_id,reference)
      returning * into attempt;
    return jsonb_build_object('id',attempt.id,'version',2);
  elsif action in ('weekly','all') then
    return (with best as (
        select distinct on(r.player) r.id,r.player,r.score,r.finished_at,r.ghost is not null as has_ghost
        from arcade_private.v82_mtb_runs r join public.arcade_profiles p on p.id=r.player
        where r.track=course and r.bike=bike_id and r.challenge is null and r.score is not null
          and (action='all' or r.finished_at>=week) and (p.banned_until is null or p.banned_until<=now())
        order by r.player,r.score,r.finished_at,r.id
      ), top as (select * from best order by score,finished_at,id limit 20)
      select coalesce(jsonb_agg(jsonb_build_object('rider',arcade_private.player_name(top.player),'score',top.score,
        'ghost',case when top.has_ghost then top.id end,'mine',top.player=who) order by top.score,top.finished_at,top.id),'[]') from top);
  elsif action='ghost' then
    select r.* into attempt from arcade_private.v82_mtb_runs r
      join public.arcade_profiles p on p.id=r.player and (p.banned_until is null or p.banned_until<=now())
      where r.id=$4 and r.ghost is not null;
    if not found then raise exception 'Ghost unavailable.'; end if;
    if attempt.challenge is not null then
      select * into event from arcade_private.v82_mtb_challenges c where c.id=attempt.challenge;
      if not coalesce(arcade_private.v82_mtb_available(event,who),false) then raise exception 'Ghost unavailable.'; end if;
    end if;
    return jsonb_build_object('track',attempt.track,'bike',attempt.bike,'recording',attempt.ghost);
  else raise exception 'Unknown MTB race action.';
  end if;
end;
$$;

-- Only the Edge Function can lease or finalise a ticket. The browser submits controls.
create or replace function public.arcade_v82_mtb_verify(
  action text, rider uuid, ticket uuid, verification uuid default null, elapsed_ms integer default null, replay jsonb default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  attempt arcade_private.v82_mtb_runs;
  event arcade_private.v82_mtb_challenges;
  stamp timestamptz := clock_timestamp();
  week timestamptz := date_trunc('week',stamp at time zone 'UTC') at time zone 'UTC';
  keep_ghost boolean;
  lease uuid;
begin
  if not exists(select 1 from public.arcade_profiles p where p.id=rider and p.username is not null
    and (p.banned_until is null or p.banned_until<=stamp)) then raise exception 'Rider unavailable.'; end if;
  select * into attempt from arcade_private.v82_mtb_runs r where r.id=ticket and r.player=rider for update;
  if not found then raise exception 'Race ticket unavailable.'; end if;
  if attempt.challenge is not null then
    select * into event from arcade_private.v82_mtb_challenges c where c.id=attempt.challenge;
    if event.status<>'accepted' or not coalesce(arcade_private.v82_mtb_available(event,rider),false) then raise exception 'Race unavailable.'; end if;
  end if;
  if attempt.score is not null then return jsonb_build_object('score',attempt.score); end if;
  if attempt.started_at+interval '12 minutes'<stamp then raise exception 'Race ticket expired.'; end if;
  if action='claim' then
    if attempt.lease_until>stamp then raise exception 'This run is already being verified.'; end if;
    if not arcade_private.v82_take_budget(rider,'mtb-verify',10,interval '15 minutes') then
      raise exception 'Too many verification requests. Try again later.';
    end if;
    lease:=gen_random_uuid();
    update arcade_private.v82_mtb_runs set lease_until=stamp+interval '12 seconds',lease_id=lease where id=ticket;
    return jsonb_build_object('track',attempt.track,'bike',attempt.bike,'lease',lease);
  elsif action='finish' then
    if attempt.lease_until is null or attempt.lease_until<=stamp or attempt.lease_id is distinct from verification then
      raise exception 'Race verification expired. Retry the recording.';
    end if;
    if elapsed_ms is null or elapsed_ms not between 26000 and 255000 or replay is null
      or jsonb_typeof(replay) is distinct from 'object' or octet_length(replay::text)>115000
      or replay->'version' is distinct from '2'::jsonb then raise exception 'Invalid replay result.'; end if;
    if extract(epoch from stamp-attempt.started_at)*1000+2000<elapsed_ms then
      raise exception 'The ticket was issued too recently for this result.';
    end if;
    perform pg_advisory_xact_lock(hashtextextended('mtb-result:'||rider::text||':'||attempt.track||':'||attempt.bike,0));
    keep_ghost:=not exists(select 1 from arcade_private.v82_mtb_runs r
      where r.player=rider and r.track=attempt.track and r.bike=attempt.bike and r.challenge is not distinct from attempt.challenge
        and (attempt.challenge is not null or r.finished_at>=week) and r.score<=elapsed_ms and r.ghost is not null);
    if keep_ghost then
      update arcade_private.v82_mtb_runs r set ghost=null
      where r.player=rider and r.track=attempt.track and r.bike=attempt.bike and r.challenge is not distinct from attempt.challenge
        and (attempt.challenge is not null or r.finished_at>=week) and r.ghost is not null;
    end if;
    update arcade_private.v82_mtb_runs set score=elapsed_ms,finished_at=stamp,
      ghost=case when keep_ghost then replay end,lease_until=null,lease_id=null where id=ticket;
    return jsonb_build_object('score',elapsed_ms);
  end if;
  raise exception 'Unknown verification action.';
end;
$$;

revoke all on function arcade_private.v82_mtb_available(arcade_private.v82_mtb_challenges,uuid) from public,anon,authenticated;
revoke all on function public.arcade_v82_mtb(text,text,text,uuid) from public,anon,authenticated;
revoke all on function public.arcade_v82_mtb_verify(text,uuid,uuid,uuid,integer,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.arcade_v82_mtb(text,text,text,uuid) to authenticated;
grant execute on function public.arcade_v82_mtb_verify(text,uuid,uuid,uuid,integer,jsonb) to service_role;

-- Legacy room RPCs already check auth.uid(). Match their grants to that contract.
revoke execute on function public.arcade_mp(text,text,text,integer,jsonb),
  public.arcade_live(text,text,text,jsonb) from public,anon;
grant execute on function public.arcade_mp(text,text,text,integer,jsonb),
  public.arcade_live(text,text,text,jsonb) to authenticated;

commit;
