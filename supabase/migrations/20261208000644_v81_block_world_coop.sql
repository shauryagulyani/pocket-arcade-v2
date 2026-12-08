begin;
create table if not exists arcade_private.v81_block_worlds (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.arcade_profiles(id) on delete cascade,
  guest_id uuid references public.arcade_profiles(id) on delete set null,
  connection uuid references arcade_private.friendships(reference) on delete set null,
  source uuid not null,
  name text not null check (length(name) between 2 and 45),
  seed integer not null check (seed>=0),
  biome text not null check (biome in ('meadow','mesa','frost')),
  edits jsonb not null check (jsonb_typeof(edits)='object' and octet_length(edits::text)<80000),
  revision integer not null default 1,
  unique(owner_id,source),
  check(guest_id is distinct from owner_id)
);
create index if not exists v81_block_guests on arcade_private.v81_block_worlds(guest_id);
create index if not exists v81_block_connection on arcade_private.v81_block_worlds(connection);
alter table arcade_private.v81_block_worlds enable row level security;
revoke all on arcade_private.v81_block_worlds from public,anon,authenticated;

create or replace function public.arcade_v81_block_world(
  action text default 'list', world_id uuid default null, friend_ref uuid default null,
  source_id uuid default null, layout jsonb default null, expected_revision integer default null,
  voxel integer default null, block integer default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  friend uuid;
  w arcade_private.v81_block_worlds;
  data jsonb;
  total integer;
  edits_count integer;
begin
  perform arcade_private.require_username();
  if action='list' then
    return jsonb_build_object(
      'friends',(select coalesce(jsonb_agg(jsonb_build_object('ref',f.reference,'name',p.username) order by p.username),'[]')
        from arcade_private.friendships f join public.arcade_profiles p on p.id=case when f.player_a=who then f.player_b else f.player_a end
        where who in (f.player_a,f.player_b) and f.accepted and p.username is not null
          and coalesce(p.banned_until<=now(),true) and not arcade_private.v7_blocked(who,p.id)),
      'worlds',(select coalesce(jsonb_agg(to_jsonb(peer) order by peer.name),'[]') from (
        select x.id,x.name,x.biome,x.owner_id=who as mine,x.guest_id is not null and x.connection is not null as shared,
          p.username as owner from arcade_private.v81_block_worlds x join public.arcade_profiles p on p.id=x.owner_id
        where x.owner_id=who or (x.guest_id=who and x.connection is not null and not arcade_private.v7_blocked(who,x.owner_id)
          and coalesce(p.banned_until<=now(),true) and arcade_private.are_friends(who,x.owner_id))
        order by x.name,x.id limit 60) peer));
  end if;

  if action='share' then
    if source_id is null then raise exception 'Choose a saved world.'; end if;
    select case when f.player_a=who then f.player_b else f.player_a end into friend
      from arcade_private.friendships f where f.reference=$3 and f.accepted and who in (f.player_a,f.player_b);
    if friend is null then raise exception 'Choose an available friend.'; end if;
    perform arcade_private.v7_lock_players(who,friend);
    if not arcade_private.are_friends(who,friend) or arcade_private.v7_blocked(who,friend)
      or exists(select 1 from public.arcade_profiles p where p.id=friend and p.banned_until>now()) then
      raise exception 'Choose an available friend.';
    end if;
    select * into w from arcade_private.v81_block_worlds x where x.owner_id=who and x.source=source_id for update;
    if found then
      if w.guest_id is distinct from friend or w.connection is distinct from friend_ref then
        perform arcade_private.v7_social_limit(who,'block-share',12);
        update arcade_private.v81_block_worlds x set guest_id=friend,connection=friend_ref where x.id=w.id returning * into w;
      end if;
    else
      if (select count(*) from arcade_private.v81_block_worlds x where x.owner_id=who)>=12 then raise exception 'You can keep 12 online worlds.'; end if;
      if jsonb_typeof(layout) is distinct from 'object' or octet_length(layout::text)>78000
        or (layout-array['format','name','seed','biome','edits'])<>'{}'
        or layout->'format' is distinct from '1'::jsonb or jsonb_typeof(layout->'name') is distinct from 'string'
        or length(btrim(layout->>'name')) not between 2 and 45
        or coalesce(layout->>'biome','') not in ('meadow','mesa','frost')
        or jsonb_typeof(layout->'seed') is distinct from 'number'
        or coalesce(layout->>'seed','') !~ '^[0-9]{1,10}$' or (layout->>'seed')::numeric>2147483647
        or jsonb_typeof(layout->'edits') is distinct from 'array' then raise exception 'Choose a valid Block World.'; end if;
      edits_count:=jsonb_array_length(layout->'edits');
      if edits_count>4096 then raise exception 'This world has too many edits.'; end if;
      if exists(select 1 from jsonb_array_elements(layout->'edits') e
        where case when jsonb_typeof(e)<>'array' then true when jsonb_array_length(e)<>2 then true
          when jsonb_typeof(e->0)<>'number' or jsonb_typeof(e->1)<>'number'
            or coalesce(e->>0,'') !~ '^[0-9]{4,5}$' or coalesce(e->>1,'') !~ '^[0-8]$' then true
          else (e->>0)::integer not between 4096 and 98303 end) then raise exception 'Invalid world edits.'; end if;
      select coalesce(jsonb_object_agg(e->>0,e->1),'{}'),count(distinct e->>0) into data,total from jsonb_array_elements(layout->'edits') e;
      if total<>edits_count then raise exception 'Duplicate world edits.'; end if;
      perform arcade_private.v7_social_limit(who,'block-share',12);
      insert into arcade_private.v81_block_worlds(owner_id,guest_id,connection,source,name,seed,biome,edits)
        values(who,friend,friend_ref,source_id,btrim(layout->>'name'),(layout->>'seed')::integer,layout->>'biome',data) returning * into w;
    end if;
  else
    select * into w from arcade_private.v81_block_worlds x where x.id=world_id for update;
    if not found or (w.owner_id<>who and (w.guest_id is distinct from who or w.connection is null
      or arcade_private.v7_blocked(who,w.owner_id) or not arcade_private.are_friends(who,w.owner_id)
      or exists(select 1 from public.arcade_profiles p where p.id=w.owner_id and p.banned_until>now()))) then
      raise exception 'Shared world unavailable.';
    end if;
    if action='unshare' then
      if w.owner_id<>who then raise exception 'Only the world owner can revoke access.'; end if;
      update arcade_private.v81_block_worlds set guest_id=null,connection=null where id=w.id returning * into w;
    elsif action='edit' and expected_revision is not distinct from w.revision then
      if voxel is null or voxel not between 4096 and 98303 or block is not null and block not between 0 and 8 then
        raise exception 'Choose an editable block.';
      end if;
      data:=case when block is null then w.edits-voxel::text else jsonb_set(w.edits,array[voxel::text],to_jsonb(block)) end;
      if not (w.edits ? voxel::text) and block is not null and (select count(*) from jsonb_object_keys(w.edits))>=4096 then
        raise exception 'This world has reached its edit limit.';
      end if;
      if data is distinct from w.edits then
        update arcade_private.v81_block_worlds set edits=data,revision=w.revision+1 where id=w.id returning * into w;
      end if;
    elsif action='get' and expected_revision=w.revision then
      return jsonb_build_object('unchanged',true);
    elsif action is null or action not in ('get','edit') then raise exception 'Unknown world action.';
    end if;
  end if;

  return jsonb_build_object('id',w.id,'revision',w.revision,'conflict',action='edit' and expected_revision is distinct from w.revision and
    (case when block is null then w.edits ? voxel::text else w.edits->voxel::text is distinct from to_jsonb(block) end),
    'map',jsonb_build_object('format',1,'name',w.name,'seed',w.seed,'biome',w.biome,'edits',
      (select coalesce(jsonb_agg(jsonb_build_array(e.key::integer,e.value) order by e.key::integer),'[]') from jsonb_each(w.edits) e)));
end;
$$;
revoke all on function public.arcade_v81_block_world(text,uuid,uuid,uuid,jsonb,integer,integer,integer) from public,anon,authenticated;
grant execute on function public.arcade_v81_block_world(text,uuid,uuid,uuid,jsonb,integer,integer,integer) to authenticated;
commit;
