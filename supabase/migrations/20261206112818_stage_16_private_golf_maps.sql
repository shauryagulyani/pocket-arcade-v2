begin;

create table if not exists arcade_private.v8_shared_golf_maps (
  id uuid primary key default gen_random_uuid(),
  connection uuid not null references arcade_private.friendships(reference) on delete cascade,
  sender uuid not null references public.arcade_profiles(id) on delete cascade,
  recipient uuid not null references public.arcade_profiles(id) on delete cascade,
  source uuid not null,
  map jsonb not null check (octet_length(map::text)<=5000),
  updated_at timestamptz not null default clock_timestamp(),
  unique (sender,recipient,source),
  check (sender<>recipient)
);
create index if not exists v8_shared_golf_maps_recipient on arcade_private.v8_shared_golf_maps(recipient,updated_at desc);
create index if not exists v8_shared_golf_maps_connection on arcade_private.v8_shared_golf_maps(connection);
alter table arcade_private.v8_shared_golf_maps enable row level security;
revoke all on arcade_private.v8_shared_golf_maps from public,anon,authenticated;

create or replace function arcade_private.v8_validate_golf_map(layout jsonb)
returns void language plpgsql immutable set search_path = '' as $$
declare
  cells text[];
  can_play boolean;
begin
  if jsonb_typeof(layout) is distinct from 'object' or octet_length(layout::text)>5000
    or (layout-array['format','name','description','environment','cells'])<>'{}'::jsonb
    or layout->'format' is distinct from '1'::jsonb
    or jsonb_typeof(layout->'name') is distinct from 'string' or length(btrim(layout->>'name')) not between 1 and 50
    or jsonb_typeof(layout->'description') is distinct from 'string' or length(layout->>'description')>200
    or coalesce(layout->>'environment','') not in ('forest','desert','coast')
    or jsonb_typeof(layout->'cells') is distinct from 'array' then raise exception 'Choose a valid Pocket Arcade golf map.';
  end if;
  if jsonb_array_length(layout->'cells')<>160 then raise exception 'Choose a valid Pocket Arcade golf map.'; end if;
  select array_agg(value order by n) into cells from jsonb_array_elements_text(layout->'cells') with ordinality items(value,n);
  if exists (select 1 from unnest(cells) t(tile) where t.tile is null or t.tile not in
    ('grass','wall','sand','water','east','south','west','north','tee','cup')) then raise exception 'Choose a valid golf tile.'; end if;
  if cardinality(array_positions(cells,'tee'))<>1 or cardinality(array_positions(cells,'cup'))<>1 then
    raise exception 'Place one tee and one cup.';
  end if;
  with recursive walk(cell) as (
    select array_position(cells,'tee')-1
    union
    select p.next from walk w
    cross join lateral (values
      (case when w.cell%16>0 then w.cell-1 end),(case when w.cell%16<15 then w.cell+1 end),
      (case when w.cell>=16 then w.cell-16 end),(case when w.cell<144 then w.cell+16 end)
    ) p(next)
    where cells[p.next+1] not in ('wall','water')
  ) select exists (select 1 from walk where cell=array_position(cells,'cup')-1) into can_play;
  if not can_play then raise exception 'Leave a route between the tee and cup.'; end if;
end;
$$;

create or replace function public.arcade_v8_shared_golf_maps(
  action text default 'list', reference uuid default null, source_id uuid default null, layout jsonb default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  friend uuid;
  entry arcade_private.v8_shared_golf_maps;
begin
  perform arcade_private.require_username();
  if action='list' then
    return (
      with connections as (
        select f.reference,p.id,p.username from arcade_private.friendships f
        join public.arcade_profiles p on p.id=case when f.player_a=who then f.player_b else f.player_a end
        where f.accepted and who in (f.player_a,f.player_b) and p.username is not null
          and coalesce(p.banned_until<=now(),true) and not arcade_private.v7_blocked(who,p.id)
      ), shares as (
        select s.id,s.map->>'name' as name,s.map->>'description' as description,s.sender=who as sent,p.username,s.updated_at
        from arcade_private.v8_shared_golf_maps s join connections p on p.reference=s.connection
        where who in (s.sender,s.recipient) order by sent desc,s.updated_at desc,s.id limit 60
      ) select jsonb_build_object('friends',(select coalesce(jsonb_agg(jsonb_build_object('reference',c.reference,'username',c.username)
          order by c.username),'[]') from connections c),
        'maps',(select coalesce(jsonb_agg(to_jsonb(s) order by s.updated_at desc,s.id),'[]') from shares s))
    );
  elsif action='share' then
    if source_id is null then raise exception 'Save the map before sharing.'; end if;
    perform arcade_private.v8_validate_golf_map(layout);
    select case when f.player_a=who then f.player_b else f.player_a end into friend
      from arcade_private.friendships f where f.reference=$2 and f.accepted and who in (f.player_a,f.player_b);
    if friend is null then raise exception 'Choose an available friend.'; end if;
    perform arcade_private.v7_lock_players(who,friend);
    if arcade_private.v7_blocked(who,friend) or not exists (select 1 from arcade_private.friendships f where f.reference=$2 and f.accepted)
      or not exists (select 1 from public.arcade_profiles p where p.id=friend and coalesce(p.banned_until<=now(),true)) then
      raise exception 'Choose an available friend.';
    end if;
    select * into entry from arcade_private.v8_shared_golf_maps m where m.sender=who and m.recipient=friend and m.source=source_id;
    if entry.map=layout then return jsonb_build_object('id',entry.id); end if;
    if entry.id is null and (select count(*) from arcade_private.v8_shared_golf_maps m where m.sender=who)>=32 then
      raise exception 'Remove an existing share before sending another map.';
    end if;
    perform arcade_private.v7_social_limit(who,'golf-map-share',12);
    insert into arcade_private.v8_shared_golf_maps(connection,sender,recipient,source,map)
      values ($2,who,friend,source_id,layout)
      on conflict (sender,recipient,source) do update set map=excluded.map,updated_at=clock_timestamp()
      returning * into entry;
    return jsonb_build_object('id',entry.id);
  elsif action in ('play','remove') then
    select * into entry from arcade_private.v8_shared_golf_maps m where m.id=$2 and who in (m.sender,m.recipient);
    if not found then raise exception 'This map share is unavailable.'; end if;
    if action='remove' then
      delete from arcade_private.v8_shared_golf_maps m where m.id=entry.id;
      return jsonb_build_object('removed',true);
    end if;
    friend := case when entry.sender=who then entry.recipient else entry.sender end;
    if arcade_private.v7_blocked(who,friend)
      or not exists (select 1 from arcade_private.friendships f where f.reference=entry.connection and f.accepted)
      or not exists (select 1 from public.arcade_profiles p where p.id=friend and coalesce(p.banned_until<=now(),true)) then
      raise exception 'This map share is unavailable.';
    end if;
    return entry.map;
  end if;
  raise exception 'Unknown map sharing action.';
end;
$$;

revoke all on function arcade_private.v8_validate_golf_map(jsonb),public.arcade_v8_shared_golf_maps(text,uuid,uuid,jsonb)
  from public,anon,authenticated;
grant execute on function public.arcade_v8_shared_golf_maps(text,uuid,uuid,jsonb) to authenticated;
commit;
