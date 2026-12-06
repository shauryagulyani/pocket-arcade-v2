begin;

create table if not exists arcade_private.v8_clubs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 3 and 36),
  tag text not null unique check (tag collate "C" ~ '^[A-Z0-9]{2,6}$'),
  logo text not null check (logo in ('comet','flag','spark','tower')),
  description text not null default '' check (length(description)<=240),
  created_at timestamptz not null default clock_timestamp()
);
create table if not exists arcade_private.v8_club_members (
  player uuid primary key references public.arcade_profiles(id) on delete cascade,
  club uuid not null references arcade_private.v8_clubs(id) on delete cascade,
  role text not null check (role in ('owner','moderator','member')),
  joined_at timestamptz not null default clock_timestamp()
);
create index if not exists v8_club_members_club on arcade_private.v8_club_members(club,joined_at);
create unique index if not exists v8_club_one_owner on arcade_private.v8_club_members(club) where role='owner';
create table if not exists arcade_private.v8_club_invites (
  club uuid references arcade_private.v8_clubs(id) on delete cascade,
  sender uuid not null references public.arcade_profiles(id) on delete cascade,
  recipient uuid references public.arcade_profiles(id) on delete cascade,
  reference uuid not null unique default gen_random_uuid(),
  expires_at timestamptz not null default (clock_timestamp()+interval '48 hours'),
  primary key (club,recipient),
  check (sender<>recipient)
);
create index if not exists v8_club_invites_recipient on arcade_private.v8_club_invites(recipient,expires_at);
create index if not exists v8_club_invites_sender on arcade_private.v8_club_invites(sender);
create index if not exists v8_club_invites_expiry on arcade_private.v8_club_invites(expires_at);
create table if not exists arcade_private.v8_club_reports (
  id uuid primary key default gen_random_uuid(),
  club uuid references arcade_private.v8_clubs(id) on delete set null,
  club_tag text not null,
  author uuid references public.arcade_profiles(id) on delete set null,
  target uuid references public.arcade_profiles(id) on delete set null,
  category text not null check (category in ('club-details','member-behaviour','other')),
  created_at timestamptz not null default clock_timestamp(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.arcade_profiles(id) on delete set null
);
create index if not exists v8_club_reports_queue on arcade_private.v8_club_reports(created_at desc) where reviewed_at is null;
create index if not exists v8_club_reports_club on arcade_private.v8_club_reports(club);
create index if not exists v8_club_reports_author on arcade_private.v8_club_reports(author);
create index if not exists v8_club_reports_target on arcade_private.v8_club_reports(target);
create index if not exists v8_club_reports_reviewer on arcade_private.v8_club_reports(reviewed_by);
alter table arcade_private.v8_clubs enable row level security;
alter table arcade_private.v8_club_members enable row level security;
alter table arcade_private.v8_club_invites enable row level security;
alter table arcade_private.v8_club_reports enable row level security;
revoke all on arcade_private.v8_clubs,arcade_private.v8_club_members,arcade_private.v8_club_invites,
  arcade_private.v8_club_reports from public,anon,authenticated;

create or replace function arcade_private.v8_club_member_departed()
returns trigger language plpgsql set search_path = '' as $$
declare replacement uuid;
begin
  if not exists (select 1 from arcade_private.v8_clubs where id=old.club) then return old; end if;
  perform pg_advisory_xact_lock(hashtextextended('pocket-arcade-v8:clubs',0));
  delete from arcade_private.v8_club_invites where club=old.club and sender=old.player;
  if not exists (select 1 from arcade_private.v8_club_members where club=old.club) then
    delete from arcade_private.v8_clubs where id=old.club;
  elsif old.role='owner' then
    select m.player into replacement from arcade_private.v8_club_members m join public.arcade_profiles p on p.id=m.player
      where m.club=old.club order by coalesce(p.banned_until>now(),false),m.role='moderator' desc,m.joined_at,m.player limit 1;
    update arcade_private.v8_club_members set role='owner' where player=replacement;
  end if;
  return old;
end;
$$;

drop trigger if exists v8_club_member_departed on arcade_private.v8_club_members;
create trigger v8_club_member_departed after delete on arcade_private.v8_club_members
for each row execute function arcade_private.v8_club_member_departed();

create or replace function arcade_private.v8_club_block()
returns trigger language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('pocket-arcade-v8:clubs',0));
  delete from arcade_private.v8_club_members a using arcade_private.v8_club_members b
    where a.player=new.blocker and b.player=new.blocked and a.club=b.club;
  delete from arcade_private.v8_club_invites i
    where (i.sender=new.blocker and i.recipient=new.blocked)
       or (i.sender=new.blocked and i.recipient=new.blocker);
  return new;
end;
$$;

drop trigger if exists v8_club_block on arcade_private.v7_blocks;
create trigger v8_club_block after insert on arcade_private.v7_blocks
for each row execute function arcade_private.v8_club_block();

create or replace function public.arcade_v8_club(
  action text default 'get', reference uuid default null, details jsonb default '{}'
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  membership arcade_private.v8_club_members;
  target arcade_private.v8_club_members;
  club_row arcade_private.v8_clubs;
  invited arcade_private.v8_club_invites;
  other_player uuid;
  connection uuid;
  name_value text;
  tag_value text;
  logo_value text;
  description_value text;
  member_count integer;
begin
  perform arcade_private.require_username();
  if action is null or action not in ('get','create','edit','invite','accept','decline','leave','delete',
    'role','transfer','remove','block','report','reports','review') then raise exception 'Unknown club action.'; end if;
  if jsonb_typeof(details) is distinct from 'object' or octet_length(details::text)>2000 then raise exception 'Invalid club details.'; end if;

  if action in ('reports','review') then
    if not exists (select 1 from public.arcade_profiles where id=who and owner) then raise exception 'Owner access required.'; end if;
    if action='review' then
      update arcade_private.v8_club_reports r set reviewed_at=clock_timestamp(),reviewed_by=who
        where r.id=$2 and r.reviewed_at is null;
    end if;
    return (select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'tag',r.club_tag,'category',r.category,
      'author',a.username,'target',t.username,'createdAt',r.created_at) order by r.created_at desc),'[]')
      from (select * from arcade_private.v8_club_reports x where x.reviewed_at is null order by x.created_at desc limit 50) r
      left join public.arcade_profiles a on a.id=r.author left join public.arcade_profiles t on t.id=r.target);
  end if;

  if action='block' then
    if $2 is null or $2=who then raise exception 'Choose another club member.'; end if;
    perform arcade_private.v7_lock_players(who,$2);
  end if;
  if action<>'get' then
    perform pg_advisory_xact_lock(hashtextextended('pocket-arcade-v8:clubs',0));
    delete from arcade_private.v8_club_invites where expires_at<=now();
  end if;
  select * into membership from arcade_private.v8_club_members m where m.player=who;

  if action in ('create','edit') then
    if action='create' and membership.club is not null then raise exception 'Leave your current club first.'; end if;
    if action='edit' and membership.role is distinct from 'owner' then raise exception 'Only the club owner can edit details.'; end if;
    name_value := btrim(details->>'name');
    tag_value := upper(btrim(details->>'tag'));
    logo_value := details->>'logo';
    description_value := btrim(coalesce(details->>'description',''));
    if name_value is null or length(name_value) not between 3 and 36
      or tag_value is null or tag_value collate "C" !~ '^[A-Z0-9]{2,6}$'
      or logo_value is null or logo_value not in ('comet','flag','spark','tower')
      or length(description_value)>240
      or exists (select 1 from jsonb_each(details) x where x.key not in ('name','tag','logo','description') or jsonb_typeof(x.value)<>'string')
      then raise exception 'Choose a name, tag and logo within the club limits.'; end if;
    if exists (select 1 from arcade_private.v8_clubs c where c.tag=tag_value and c.id is distinct from membership.club) then
      raise exception 'Choose an available club tag.';
    end if;
    if action='create' then
      perform arcade_private.v7_social_limit(who,'club-create',6);
      insert into arcade_private.v8_clubs(name,tag,description,logo) values (name_value,tag_value,description_value,logo_value) returning * into club_row;
      insert into arcade_private.v8_club_members(player,club,role) values (who,club_row.id,'owner');
    else
      update arcade_private.v8_clubs c set name=name_value,tag=tag_value,description=description_value,logo=logo_value where c.id=membership.club;
    end if;
  elsif action in ('accept','decline') then
    select * into invited from arcade_private.v8_club_invites i where i.reference=$2 and i.recipient=who and expires_at>now();
    if not found then raise exception 'Club invitation unavailable.'; end if;
    if action='accept' then
      if membership.club is not null then raise exception 'Leave your current club first.'; end if;
      if not arcade_private.are_friends(who,invited.sender) or not exists (
        select 1 from arcade_private.v8_club_members m join public.arcade_profiles p on p.id=m.player
        where m.club=invited.club and m.player=invited.sender and m.role in ('owner','moderator') and coalesce(p.banned_until<=now(),true)
      ) or exists (select 1 from arcade_private.v8_club_members m where m.club=invited.club and arcade_private.v7_blocked(m.player,who)) then
        raise exception 'Club invitation unavailable.';
      end if;
      if (select count(*) from arcade_private.v8_club_members m where m.club=invited.club)>=20 then
        raise exception 'This club has reached its 20-player limit.';
      end if;
      insert into arcade_private.v8_club_members(player,club,role) values (who,invited.club,'member');
    end if;
    delete from arcade_private.v8_club_invites i where i.reference=invited.reference;
  elsif action<>'get' then
    if membership.club is null then raise exception 'Join a club first.'; end if;
    if action in ('invite','remove') and membership.role not in ('owner','moderator') then raise exception 'Club staff access required.'; end if;
    if action in ('delete','role','transfer') and membership.role<>'owner' then raise exception 'Only the club owner can do this.'; end if;
    if action in ('role','transfer','remove','block') or (action='report' and $2 is not null) then
      select * into target from arcade_private.v8_club_members m where m.player=$2 and m.club=membership.club and m.player<>who;
      if not found then raise exception 'Choose another club member.'; end if;
    end if;

    if action='invite' then
      select case when f.player_a=who then f.player_b else f.player_a end into other_player
        from arcade_private.friendships f where f.reference=$2 and f.accepted and who in (f.player_a,f.player_b);
      if other_player is null or exists (select 1 from arcade_private.v8_club_members m where m.player=other_player)
        or exists (select 1 from public.arcade_profiles p where p.id=other_player and (p.banned_until>now() or p.username is null))
        or exists (select 1 from arcade_private.v8_club_members m where m.club=membership.club
          and arcade_private.v7_blocked(m.player,other_player)) then raise exception 'Friend unavailable for a club invitation.'; end if;
      if (select count(*) from arcade_private.v8_club_members m where m.club=membership.club)>=20 then
        raise exception 'This club has reached its 20-player limit.';
      end if;
      perform arcade_private.v7_social_limit(who,'club-invite',30);
      insert into arcade_private.v8_club_invites(club,sender,recipient) values (membership.club,who,other_player)
        on conflict (club,recipient) do nothing;
    elsif action='role' then
      if details->>'role' is null or details->>'role' not in ('moderator','member') then raise exception 'Choose a valid club role.'; end if;
      update arcade_private.v8_club_members m set role=details->>'role' where m.player=target.player;
      if details->>'role'='member' then delete from arcade_private.v8_club_invites i where i.sender=target.player; end if;
    elsif action='transfer' then
      if exists (select 1 from public.arcade_profiles where id=target.player and banned_until>now()) then
        raise exception 'This club member is unavailable.';
      end if;
      update arcade_private.v8_club_members m set role='member' where m.player=who;
      update arcade_private.v8_club_members m set role='owner' where m.player=target.player;
      delete from arcade_private.v8_club_invites i where i.sender=who;
    elsif action='remove' then
      if target.role='owner' or (target.role='moderator' and membership.role<>'owner') then raise exception 'This member is protected.'; end if;
      delete from arcade_private.v8_club_members m where m.player=target.player;
    elsif action='leave' then
      delete from arcade_private.v8_club_members m where m.player=who;
    elsif action='delete' then
      delete from arcade_private.v8_clubs c where c.id=membership.club;
    elsif action='block' then
      select f.reference into connection from arcade_private.friendships f
        where f.player_a=least(who,target.player) and f.player_b=greatest(who,target.player);
      if connection is not null then
        perform public.arcade_v7_social('block',reference=>connection);
      else
        insert into arcade_private.v7_blocks(blocker,blocked) values (who,target.player) on conflict do nothing;
      end if;
    elsif action='report' then
      if details->>'category' is null or details->>'category' not in ('club-details','member-behaviour','other') then
        raise exception 'Choose a report category.';
      end if;
      perform arcade_private.v7_social_limit(who,'club-report',8);
      insert into arcade_private.v8_club_reports(club,club_tag,author,target,category)
        select c.id,c.tag,who,target.player,details->>'category' from arcade_private.v8_clubs c where c.id=membership.club;
    end if;
  end if;

  select * into membership from arcade_private.v8_club_members m where m.player=who;
  select * into club_row from arcade_private.v8_clubs c where c.id=membership.club;
  select count(*) into member_count from arcade_private.v8_club_members m where m.club=membership.club;
  return jsonb_build_object(
    'club',case when club_row.id is not null then jsonb_build_object('id',club_row.id,'name',club_row.name,'tag',club_row.tag,'logo',club_row.logo,
      'description',club_row.description,'role',membership.role,'count',member_count,'createdAt',club_row.created_at) end,
    'members',(select coalesce(jsonb_agg(jsonb_build_object('id',m.player,'name',p.username,'role',m.role,
      'self',m.player=who,'xp',coalesce(x.total,0)) order by m.role='owner' desc,m.joined_at,m.player),'[]')
      from arcade_private.v8_club_members m join public.arcade_profiles p on p.id=m.player
      left join lateral (select sum(r.xp) total from arcade_private.v7_rewards r where r.player=m.player) x on true
      where m.club=membership.club and (m.player=who or not arcade_private.v7_blocked(who,m.player))),
    'invites',(select coalesce(jsonb_agg(jsonb_build_object('id',i.reference,'name',c.name,'tag',c.tag,'inviter',p.username)
      order by i.expires_at),'[]') from arcade_private.v8_club_invites i join arcade_private.v8_clubs c on c.id=i.club
      join public.arcade_profiles p on p.id=i.sender
      join arcade_private.v8_club_members m on m.player=i.sender and m.club=i.club
      where i.recipient=who and i.expires_at>now() and m.role in ('owner','moderator')
        and coalesce(p.banned_until<=now(),true) and arcade_private.are_friends(i.sender,who)
        and not exists (select 1 from arcade_private.v8_club_members other where other.club=i.club and arcade_private.v7_blocked(who,other.player)))
  );
end;
$$;

revoke all on function arcade_private.v8_club_member_departed(),arcade_private.v8_club_block(),public.arcade_v8_club(text,uuid,jsonb)
  from public,anon,authenticated;
grant execute on function public.arcade_v8_club(text,uuid,jsonb) to authenticated;

commit;
