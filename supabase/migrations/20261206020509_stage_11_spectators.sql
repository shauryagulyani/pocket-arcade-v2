begin;

create table if not exists arcade_private.v8_spectator_settings (
  lobby uuid primary key references public.arcade_mp_rooms(lobby_id) on delete cascade,
  host_allows boolean not null default false,
  guest_allows uuid references public.arcade_profiles(id) on delete set null
);
create index if not exists v8_spectator_settings_guest on arcade_private.v8_spectator_settings(guest_allows);
create table if not exists arcade_private.v8_spectator_invites (
  lobby uuid references arcade_private.v8_spectator_settings(lobby) on delete cascade,
  spectator uuid references public.arcade_profiles(id) on delete cascade,
  reference uuid not null unique default gen_random_uuid(),
  expires_at timestamptz not null,
  primary key (lobby,spectator)
);
create index if not exists v8_spectator_invites_player on arcade_private.v8_spectator_invites(spectator,expires_at);
alter table arcade_private.v8_spectator_settings enable row level security;
alter table arcade_private.v8_spectator_invites enable row level security;
revoke all on arcade_private.v8_spectator_settings,arcade_private.v8_spectator_invites from public,anon,authenticated;

create or replace function arcade_private.v8_spectator_rooms(who uuid)
returns table (lobby uuid, game text, host_name text, phase text, expires_at timestamptz)
language sql stable set search_path = '' as $$
  select i.lobby,r.game,h.username,r.phase,i.expires_at
  from arcade_private.v8_spectator_invites i
  join arcade_private.v8_spectator_settings s on s.lobby=i.lobby
  join arcade_private.rooms r on r.engine='turn' and r.lobby_id=i.lobby
  join public.arcade_profiles h on h.id=r.host
  join public.arcade_profiles g on g.id=r.guest
  where i.spectator=who and i.expires_at>now() and r.expires_at>now()
    and r.phase in ('playing','result') and r.game in ('shootout','moto')
    and s.host_allows and s.guest_allows=r.guest
    and coalesce(h.banned_until<=now(),true) and coalesce(g.banned_until<=now(),true)
    and arcade_private.are_friends(r.host,who)
    and not arcade_private.v7_blocked(r.host,who) and not arcade_private.v7_blocked(r.guest,who)
    and not arcade_private.v7_blocked(r.host,r.guest);
$$;

create or replace function public.arcade_v8_spectate(
  action text default 'list', lobby_id uuid default null, reference uuid default null, allow_watch boolean default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  match arcade_private.rooms;
  settings arcade_private.v8_spectator_settings;
  other_player uuid;
  total bigint;
  scoreboard jsonb;
begin
  perform arcade_private.require_username();
  if action='list' then
    return (select coalesce(jsonb_agg(jsonb_build_object('id',x.lobby,'game',x.game,'host',x.host_name,
      'phase',x.phase) order by x.expires_at),'[]') from arcade_private.v8_spectator_rooms(who) x);
  elsif action='leave' then
    delete from arcade_private.v8_spectator_invites i where i.lobby=$2 and i.spectator=who;
    return jsonb_build_object('left',true);
  elsif action='watch' then
    select jsonb_build_object('game',r.game,'phase',authorized.phase,'rounds',case when r.game='shootout' then m.shootout_rounds else 1 end,
        'shots',jsonb_array_length(m.moves),'players',jsonb_build_array(
          jsonb_build_object('name',arcade_private.player_name(r.host),'score',coalesce(scores.host_score,0)),
          jsonb_build_object('name',arcade_private.player_name(r.guest),'score',coalesce(scores.guest_score,0))
        )) into scoreboard
      from arcade_private.v8_spectator_rooms(who) authorized
      join arcade_private.rooms r on r.engine='turn' and r.lobby_id=authorized.lobby
      join public.arcade_mp_rooms m on m.lobby_id=r.lobby_id
      cross join lateral (
        select sum((shot->>'points')::integer) filter (where n%2=1) as host_score,
          sum((shot->>'points')::integer) filter (where n%2=0) as guest_score
        from jsonb_array_elements(m.moves) with ordinality frames(shot,n)
      ) scores
      where authorized.lobby=$2;
    if not found then raise exception 'Spectator access unavailable.'; end if;
    return scoreboard;
  end if;

  if action is null or action not in ('manage','allow','invite','revoke') then raise exception 'Unknown spectator action.'; end if;
  if action<>'manage' then perform pg_advisory_xact_lock(hashtextextended($2::text,90301)); end if;
  select * into match from arcade_private.rooms r where r.engine='turn' and r.lobby_id=$2
    and r.game in ('shootout','moto') and r.phase in ('playing','result')
    and who in (r.host,r.guest) and r.expires_at>now();
  if not found or match.guest is null then raise exception 'This match does not offer spectator access.'; end if;
  if arcade_private.v7_blocked(match.host,match.guest) then raise exception 'Spectator access unavailable.'; end if;

  if action='allow' then
    if allow_watch is null then raise exception 'Choose whether to allow spectators.'; end if;
    insert into arcade_private.v8_spectator_settings as s (lobby,host_allows,guest_allows)
      values ($2,who=match.host and allow_watch,case when who=match.guest and allow_watch then who end)
      on conflict (lobby) do update set host_allows=case when who=match.host then allow_watch else s.host_allows end,
        guest_allows=case when who=match.guest then case when allow_watch then who end else s.guest_allows end;
    if not allow_watch then delete from arcade_private.v8_spectator_invites i where i.lobby=$2; end if;
  end if;

  select * into settings from arcade_private.v8_spectator_settings s where s.lobby=$2;

  if action='invite' then
    if who<>match.host or settings.host_allows is distinct from true or settings.guest_allows is distinct from match.guest then
      raise exception 'Both players must allow spectators before the host can send invitations.';
    end if;
    select case when f.player_a=who then f.player_b else f.player_a end into other_player
      from arcade_private.friendships f where f.reference=$3 and f.accepted and who in (f.player_a,f.player_b);
    if other_player is null or other_player=match.guest then raise exception 'Friend unavailable for spectating.'; end if;
    perform arcade_private.v7_lock_players(who,other_player);
    if not arcade_private.are_friends(who,other_player) or arcade_private.v7_blocked(who,other_player)
      or arcade_private.v7_blocked(match.guest,other_player) or exists (
        select 1 from public.arcade_profiles p where p.id=other_player and (p.banned_until>now() or p.username is null)
      ) then raise exception 'Friend unavailable for spectating.'; end if;
    delete from arcade_private.v8_spectator_invites i where i.lobby=$2 and i.expires_at<=now();
    if not exists (select 1 from arcade_private.v8_spectator_invites i where i.lobby=$2 and i.spectator=other_player) then
      select count(*) into total from arcade_private.v8_spectator_invites i where i.lobby=$2;
      if total>=4 then raise exception 'All four spectator slots are reserved.'; end if;
      perform arcade_private.v7_social_limit(who,'spectator',30);
      insert into arcade_private.v8_spectator_invites(lobby,spectator,expires_at)
        values ($2,other_player,least(match.expires_at,clock_timestamp()+interval '30 minutes'));
    end if;
  elsif action='revoke' then
    delete from arcade_private.v8_spectator_invites i where i.lobby=$2 and i.reference=$3;
  end if;

  return jsonb_build_object('host',who=match.host,'allowed',
    coalesce(case when who=match.host then settings.host_allows else settings.guest_allows=who end,false),
    'shared',coalesce(settings.host_allows and settings.guest_allows=match.guest,false),
    'invites',(select coalesce(jsonb_agg(jsonb_build_object('id',i.reference,'username',p.username) order by p.username),'[]')
      from arcade_private.v8_spectator_invites i join public.arcade_profiles p on p.id=i.spectator
      where i.lobby=$2 and i.expires_at>now()));
end;
$$;

revoke all on function arcade_private.v8_spectator_rooms(uuid), public.arcade_v8_spectate(text,uuid,uuid,boolean)
  from public,anon,authenticated;
grant execute on function public.arcade_v8_spectate(text,uuid,uuid,boolean) to authenticated;

commit;
