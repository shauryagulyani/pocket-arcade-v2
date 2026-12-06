begin;

create table if not exists arcade_private.v8_parties (
  id uuid primary key default gen_random_uuid(),
  leader uuid not null references public.arcade_profiles(id) on delete cascade,
  updated_at timestamptz not null default clock_timestamp(),
  lobby uuid
);
create index if not exists v8_parties_updated on arcade_private.v8_parties (updated_at);
create index if not exists v8_parties_leader on arcade_private.v8_parties (leader);
create table if not exists arcade_private.v8_party_members (
  player uuid primary key references public.arcade_profiles(id) on delete cascade,
  party uuid not null references arcade_private.v8_parties(id) on delete cascade,
  joined_at timestamptz not null default clock_timestamp(),
  ready boolean not null default false
);
create index if not exists v8_party_members_party on arcade_private.v8_party_members (party, joined_at);
create table if not exists arcade_private.v8_party_invites (
  reference uuid primary key default gen_random_uuid(),
  party uuid not null references arcade_private.v8_parties(id) on delete cascade,
  recipient uuid not null references public.arcade_profiles(id) on delete cascade,
  expires_at timestamptz not null default (clock_timestamp() + interval '15 minutes'),
  unique (party,recipient)
);
create index if not exists v8_party_invites_recipient on arcade_private.v8_party_invites (recipient,expires_at);
create index if not exists v8_party_invites_expiry on arcade_private.v8_party_invites (expires_at);
alter table arcade_private.v8_parties enable row level security;
alter table arcade_private.v8_party_members enable row level security;
alter table arcade_private.v8_party_invites enable row level security;
revoke all on arcade_private.v8_parties, arcade_private.v8_party_members, arcade_private.v8_party_invites from public, anon, authenticated;

create or replace function arcade_private.v8_party_depart(party_id uuid, player_id uuid)
returns void language plpgsql set search_path = '' as $$
declare successor uuid;
begin
  delete from arcade_private.v8_party_members where party=party_id and player=player_id;
  select m.player into successor from arcade_private.v8_party_members m
    join public.arcade_profiles p on p.id=m.player
    where m.party=party_id and coalesce(p.banned_until<=now(),true)
    order by m.joined_at,m.player limit 1;
  if not found then
    delete from arcade_private.v8_parties where id=party_id;
  else
    update arcade_private.v8_parties set leader=successor,lobby=null where id=party_id and leader=player_id;
    if found then delete from arcade_private.v8_party_invites where party=party_id; end if;
    update arcade_private.v8_party_members set ready=false where party=party_id and ready;
  end if;
end;
$$;

create or replace function arcade_private.v8_party_block()
returns trigger language plpgsql set search_path = '' as $$
declare party_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('pocket-arcade-v8:parties',0));
  select a.party into party_id from arcade_private.v8_party_members a
    join arcade_private.v8_party_members b on b.party=a.party
    where a.player=new.blocker and b.player=new.blocked;
  if found then perform arcade_private.v8_party_depart(party_id,new.blocker); end if;
  delete from arcade_private.v8_party_invites i using arcade_private.v8_parties p
    where i.party=p.id and ((i.recipient=new.blocker and p.leader=new.blocked)
      or (i.recipient=new.blocked and p.leader=new.blocker));
  return new;
end;
$$;

drop trigger if exists v8_party_block on arcade_private.v7_blocks;
create trigger v8_party_block after insert on arcade_private.v7_blocks
for each row execute function arcade_private.v8_party_block();

create or replace function public.arcade_v8_party(
  action text default 'get', reference uuid default null, ready boolean default null, game_id text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  party_row arcade_private.v8_parties;
  invite arcade_private.v8_party_invites;
  target uuid;
  member_count integer;
  match_engine text;
  match_game text;
  room jsonb;
begin
  perform arcade_private.require_username();
  if action is null or action not in ('get','create','invite','accept','decline','ready','transfer','remove','leave','launch') then
    raise exception 'Unknown party action.';
  end if;
  if action<>'get' then
    -- Party operations are infrequent and small. A shared mutation lock makes seats and leadership atomic.
    perform pg_advisory_xact_lock(hashtextextended('pocket-arcade-v8:parties',0));
    delete from arcade_private.v8_parties where updated_at<=now()-interval '24 hours';
    delete from arcade_private.v8_party_invites where expires_at<=now();
  end if;

  select p.* into party_row from arcade_private.v8_parties p join arcade_private.v8_party_members m on m.party=p.id
    where m.player=who and p.updated_at>now()-interval '24 hours';

  if action='create' then
    if party_row.id is not null then raise exception 'Leave your current party first.'; end if;
    perform arcade_private.v7_social_limit(who,'party-create',24);
    insert into arcade_private.v8_parties (leader) values (who) returning * into party_row;
    insert into arcade_private.v8_party_members (player,party) values (who,party_row.id);
  elsif action in ('accept','decline') then
    select i.* into invite from arcade_private.v8_party_invites i where i.reference=$2 and i.recipient=who;
    if not found then raise exception 'Party invitation unavailable.'; end if;
    if action='accept' then
      if party_row.id is not null then raise exception 'Leave your current party before accepting.'; end if;
      select * into party_row from arcade_private.v8_parties where id=invite.party;
      if not found or not arcade_private.are_friends(who,party_row.leader)
        or exists (select 1 from public.arcade_profiles p where p.id=party_row.leader and p.banned_until>now())
        or exists (select 1 from arcade_private.v8_party_members m where m.party=invite.party
          and arcade_private.v7_blocked(who,m.player)) then
        raise exception 'Party invitation unavailable.';
      end if;
      if (select count(*) from arcade_private.v8_party_members where party=invite.party)>=4 then
        raise exception 'This party already has four players.';
      end if;
      insert into arcade_private.v8_party_members (player,party) values (who,invite.party);
      update arcade_private.v8_party_members set ready=false where party=invite.party and v8_party_members.ready;
    end if;
    delete from arcade_private.v8_party_invites i where i.reference=invite.reference;
  elsif action<>'get' then
    if party_row.id is null then raise exception 'Join a party first.'; end if;
    if action in ('invite','transfer','remove','launch') and party_row.leader<>who then
      raise exception 'Only the party leader can do this.';
    end if;
    if action='ready' then
      if $3 is null then raise exception 'Choose a ready status.'; end if;
      update arcade_private.v8_party_members m set ready=$3 where m.player=who;
    elsif action='leave' then
      perform arcade_private.v8_party_depart(party_row.id,who);
      party_row := null;
    elsif action='invite' then
      select case when f.player_a=who then f.player_b else f.player_a end into target
        from arcade_private.friendships f where f.reference=$2 and f.accepted and who in (f.player_a,f.player_b);
      if target is null or exists (select 1 from arcade_private.v8_party_members where player=target)
        or exists (select 1 from public.arcade_profiles p where p.id=target and (p.banned_until>now() or p.username is null))
        or exists (select 1 from arcade_private.v8_party_members m where m.party=party_row.id
          and arcade_private.v7_blocked(target,m.player)) then
        raise exception 'Friend unavailable for a party invitation.';
      end if;
      if (select count(*) from arcade_private.v8_party_members where party=party_row.id)>=4 then
        raise exception 'This party already has four players.';
      end if;
      perform arcade_private.v7_social_limit(who,'party-invite',30);
      insert into arcade_private.v8_party_invites (party,recipient) values (party_row.id,target)
        on conflict (party,recipient) do nothing;
    elsif action in ('transfer','remove') then
      if $2 is null or $2=who or not exists (
        select 1 from arcade_private.v8_party_members m where m.party=party_row.id and m.player=$2
      ) then raise exception 'Choose another party member.'; end if;
      if action='transfer' then
        if exists (select 1 from public.arcade_profiles where id=$2 and banned_until>now()) then
          raise exception 'This party member is unavailable.';
        end if;
        update arcade_private.v8_parties set leader=$2,lobby=null where id=party_row.id;
        delete from arcade_private.v8_party_invites where party=party_row.id;
      else
        perform arcade_private.v8_party_depart(party_row.id,$2);
      end if;
    elsif action='launch' then
      select g.engine,g.game into match_engine,match_game from (values
        ('turn:chess','turn','chess'), ('turn:shootout','turn','shootout'),
        ('live:pong','live','pong'), ('webgl:buildbattle','webgl','buildbattle')
      ) g(key,engine,game) where g.key=$4;
      if not found then raise exception 'Choose a supported party game.'; end if;
      select count(*) into member_count from arcade_private.v8_party_members where party=party_row.id;
      if member_count<>2 then raise exception 'This game requires a party of exactly two players.'; end if;
      if exists (select 1 from arcade_private.v8_party_members m where m.party=party_row.id and not m.ready) then
        raise exception 'Both party members must be ready.';
      end if;
      select m.player into target from arcade_private.v8_party_members m where m.party=party_row.id and m.player<>who;
      if not arcade_private.are_friends(who,target) or arcade_private.v7_blocked(who,target)
        or exists (select 1 from public.arcade_profiles where id=target and banned_until>now()) then
        raise exception 'The other player must be an available friend.';
      end if;
      if exists (select 1 from arcade_private.rooms r where r.lobby_id=party_row.lobby
        and r.expires_at>now() and (r.phase='playing' or (r.phase='lobby' and r.join_until>now()))) then
        raise exception 'Close or finish the current party match first.';
      end if;
      perform arcade_private.v7_social_limit(who,'party-launch',32);
      room := public.arcade_v7_create_room(match_engine,match_game,'invite');
      update arcade_private.v8_parties set lobby=(room->>'id')::uuid where id=party_row.id;
      insert into arcade_private.v7_game_invites (lobby,engine,sender,recipient,expires_at)
        values ((room->>'id')::uuid,match_engine,who,target,clock_timestamp()+interval '15 minutes');
      update arcade_private.v8_party_members set ready=false where party=party_row.id and v8_party_members.ready;
    end if;
  end if;
  if party_row.id is not null and action not in ('get','decline') then
    update arcade_private.v8_parties set updated_at=clock_timestamp() where id=party_row.id returning * into party_row;
  end if;

  return jsonb_build_object(
    'leader',coalesce(party_row.leader=who,false),'inParty',party_row.id is not null,
    'members',(select coalesce(jsonb_agg(jsonb_build_object('id',m.player,'name',p.username,
       'leader',m.player=party_row.leader,'ready',m.ready,'self',m.player=who) order by m.joined_at,m.player),'[]')
      from arcade_private.v8_party_members m join public.arcade_profiles p on p.id=m.player
      where m.party=party_row.id and coalesce(p.banned_until<=now(),true)),
    'invites',(select coalesce(jsonb_agg(jsonb_build_object('id',i.reference,'leader',p.username)
       order by i.expires_at),'[]')
      from arcade_private.v8_party_invites i join arcade_private.v8_parties x on x.id=i.party
      join public.arcade_profiles p on p.id=x.leader
      where i.recipient=who and i.expires_at>now() and x.updated_at>now()-interval '24 hours'
        and coalesce(p.banned_until<=now(),true) and arcade_private.are_friends(who,x.leader)
        and not exists (select 1 from arcade_private.v8_party_members m where m.party=i.party
          and arcade_private.v7_blocked(who,m.player))),
    'match',(select jsonb_build_object('id',r.lobby_id,'engine',r.engine,'game',r.game,'invite',i.reference)
      from arcade_private.rooms r left join arcade_private.v7_game_invites i
        on i.lobby=r.lobby_id and i.recipient=who and i.expires_at>now()
      where r.lobby_id=party_row.lobby and r.expires_at>now() and r.phase<>'closed'
        and (who in (r.host,r.guest) or (i.reference is not null and r.join_until>now()
          and arcade_private.are_friends(who,r.host)))
        and not arcade_private.v7_blocked(r.host,case when who=r.host then coalesce(r.guest,who) else who end))
  );
end;
$$;

revoke all on function arcade_private.v8_party_depart(uuid,uuid), arcade_private.v8_party_block(),
  public.arcade_v8_party(text,uuid,boolean,text) from public, anon, authenticated;
grant execute on function public.arcade_v8_party(text,uuid,boolean,text) to authenticated;

commit;
