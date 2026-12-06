begin;

create table if not exists arcade_private.v8_activity_privacy (
  player uuid primary key references public.arcade_profiles(id) on delete cascade,
  sharing text[] not null default '{}' check (
    cardinality(sharing)<=4 and sharing <@ array['achievement','record','cosmetic','match']::text[]
  )
);
create table if not exists arcade_private.v8_favourite_friends (
  player uuid references public.arcade_profiles(id) on delete cascade,
  connection uuid references arcade_private.friendships(reference) on delete cascade,
  primary key (player,connection)
);
create index if not exists v8_favourite_friends_connection on arcade_private.v8_favourite_friends(connection);
create table if not exists arcade_private.v8_turn_results (
  lobby uuid primary key,
  game text not null check (game in ('shootout','moto')),
  host uuid not null references public.arcade_profiles(id) on delete cascade,
  guest uuid not null references public.arcade_profiles(id) on delete cascade,
  outcome smallint not null check (outcome in (-1,0,1)),
  finished_at timestamptz not null default clock_timestamp(),
  check (host<>guest)
);
create index if not exists v8_turn_results_host on arcade_private.v8_turn_results(host,finished_at desc);
create index if not exists v8_turn_results_guest on arcade_private.v8_turn_results(guest,finished_at desc);
create index if not exists v8_turn_results_expiry on arcade_private.v8_turn_results(finished_at);
alter table arcade_private.v8_activity_privacy enable row level security;
alter table arcade_private.v8_favourite_friends enable row level security;
alter table arcade_private.v8_turn_results enable row level security;
revoke all on arcade_private.v8_activity_privacy,arcade_private.v8_favourite_friends,arcade_private.v8_turn_results
  from public,anon,authenticated;

create or replace function arcade_private.v8_record_turn_result()
returns trigger language plpgsql set search_path = '' as $$
declare host_score bigint; guest_score bigint;
begin
  if new.game not in ('shootout','moto') or new.closed or not new.started or new.guest_id is null
    or new.moves is not distinct from old.moves or jsonb_array_length(new.moves)<>
      (case when new.game='shootout' then new.shootout_rounds*2 else 2 end) then return new; end if;
  select sum((m->>'points')::integer) filter (where n%2=1),
         sum((m->>'points')::integer) filter (where n%2=0)
    into host_score,guest_score from jsonb_array_elements(new.moves) with ordinality moves(m,n);
  insert into arcade_private.v8_turn_results(lobby,game,host,guest,outcome) values
    (new.lobby_id,new.game,new.host_id,new.guest_id,sign(host_score-guest_score)::smallint)
    on conflict (lobby) do nothing;
  delete from arcade_private.v8_turn_results where finished_at<now()-interval '14 days';
  return new;
end;
$$;

drop trigger if exists v8_record_turn_result on public.arcade_mp_rooms;
create trigger v8_record_turn_result after update of moves on public.arcade_mp_rooms
for each row execute function arcade_private.v8_record_turn_result();

create or replace function public.arcade_v8_activity(
  action text default 'get', sharing jsonb default null, reference uuid default null, enabled boolean default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  accepted_flags text[];
  cutoff timestamptz := now()-interval '14 days';
begin
  perform arcade_private.require_username();
  if action='sharing' then
    if jsonb_typeof(sharing) is distinct from 'array' or octet_length(sharing::text)>80 then
      raise exception 'Choose activity sharing settings.';
    end if;
    if jsonb_array_length(sharing)>4 or exists (select 1 from jsonb_array_elements(sharing) choice
      where jsonb_typeof(choice)<>'string' or (choice#>>'{}') not in ('achievement','record','cosmetic','match')) then
      raise exception 'Choose activity sharing settings.';
    end if;
    select coalesce(array_agg(distinct choice),'{}') into accepted_flags from jsonb_array_elements_text(sharing) flags(choice);
    insert into arcade_private.v8_activity_privacy(player,sharing) values (who,accepted_flags)
      on conflict (player) do update set sharing=excluded.sharing;
  elsif action='favourite' then
    if enabled is null or not exists (
      select 1 from arcade_private.friendships f where f.reference=$3 and f.accepted and who in (f.player_a,f.player_b)
    ) then raise exception 'Choose an accepted friend.'; end if;
    if enabled then
      insert into arcade_private.v8_favourite_friends(player,connection) values (who,$3) on conflict do nothing;
    else
      delete from arcade_private.v8_favourite_friends f where f.player=who and f.connection=$3;
    end if;
  elsif action is distinct from 'get' then raise exception 'Unknown activity action.'; end if;

  return (
    with friends as (
      select f.reference, p.id,p.username, own.connection is not null as favourite,coalesce(s.sharing,'{}') as shares
      from arcade_private.friendships f
      join public.arcade_profiles p on p.id=case when f.player_a=who then f.player_b else f.player_a end
      left join arcade_private.v8_activity_privacy s on s.player=p.id
      left join arcade_private.v8_favourite_friends own on own.player=who and own.connection=f.reference
      where f.accepted and who in (f.player_a,f.player_b) and p.username is not null
        and coalesce(p.banned_until<=now(),true) and not arcade_private.v7_blocked(who,p.id)
    ), events as (
      select f.username,'achievement' as kind,substr(r.reward,13) as subject,null::text as result,r.awarded_at as happened
      from friends f join arcade_private.v7_rewards r on r.player=f.id
      where 'achievement'=any(f.shares) and r.reward like 'achievement:%' and r.awarded_at>=cutoff
      union all
      select f.username,'record',r.game,r.score::text,r.updated_at
      from friends f join public.arcade_ranks r on r.player_id=f.id
      where 'record'=any(f.shares) and r.period_start=date '1970-01-01' and r.updated_at>=cutoff
      union all
      select f.username,'cosmetic',x.item,null,min(x.created_at)
      from friends f cross join lateral (
        select g.item,g.created_at from public.arcade_gifts g where g.recipient_id=f.id and g.kind='item'
        union all
        select e.item,e.created_at from arcade_private.v8_wallet_entries e where e.player=f.id and e.item is not null
      ) x
      where 'cosmetic'=any(f.shares) group by f.id,f.username,x.item having min(x.created_at)>=cutoff
      union all
      select f.username,'match',m.game,case when m.outcome=0 then 'draw'
        when (m.host=f.id and m.outcome=1) or (m.guest=f.id and m.outcome=-1) then 'win' else 'loss' end,m.finished_at
      from friends f join arcade_private.v8_turn_results m on f.id in (m.host,m.guest)
      where 'match'=any(f.shares) and m.finished_at>=cutoff
    ), opponents as (
      select case when m.host=who then m.guest else m.host end as player,m.finished_at
      from arcade_private.v8_turn_results m where who in (m.host,m.guest) and m.finished_at>=cutoff
    )
    select jsonb_build_object(
      'sharing',coalesce((select to_jsonb(s.sharing) from arcade_private.v8_activity_privacy s where s.player=who),'[]'),
      'friends',(select coalesce(jsonb_agg(jsonb_build_object('reference',f.reference,'username',f.username,'favourite',f.favourite)
        order by f.favourite desc,f.username),'[]') from friends f),
      'feed',(select coalesce(jsonb_agg(jsonb_build_object('username',v.username,'kind',v.kind,
        'subject',v.subject,'result',v.result,'happened',v.happened) order by v.happened desc),'[]')
        from (select * from events e order by e.happened desc,e.username,e.kind limit 30) v),
      'recent',(select coalesce(jsonb_agg(jsonb_build_object('username',p.username,'lastMatch',p.last_match)
        order by p.last_match desc),'[]') from (
          select p.id,p.username,max(o.finished_at) last_match from opponents o
          join public.arcade_profiles p on p.id=o.player
          where p.username is not null and coalesce(p.banned_until<=now(),true) and not arcade_private.v7_blocked(who,p.id)
          group by p.id,p.username order by last_match desc,p.username limit 12
        ) p)
    )
  );
end;
$$;

revoke all on function arcade_private.v8_record_turn_result(),public.arcade_v8_activity(text,jsonb,uuid,boolean)
  from public,anon,authenticated;
grant execute on function public.arcade_v8_activity(text,jsonb,uuid,boolean) to authenticated;

commit;
