begin;
create table arcade_private.v81_block_editors (
  world uuid not null references arcade_private.v81_block_worlds(id) on delete cascade,
  player uuid not null references public.arcade_profiles(id) on delete cascade,
  connection uuid not null references arcade_private.friendships(reference) on delete cascade,
  primary key(world,player),
  unique(world,connection)
);
create index v81_block_editor_player on arcade_private.v81_block_editors(player,world);
create index v81_block_editor_connection on arcade_private.v81_block_editors(connection);
alter table arcade_private.v81_block_editors enable row level security;
revoke all on arcade_private.v81_block_editors from public,anon,authenticated;

-- Move existing invites into the roster. World IDs, edits and revisions stay intact.
insert into arcade_private.v81_block_editors(world,player,connection)
select w.id,w.guest_id,w.connection
from arcade_private.v81_block_worlds w join arcade_private.friendships f on f.reference=w.connection
where w.guest_id is not null and f.accepted
  and w.owner_id in (f.player_a,f.player_b) and w.guest_id in (f.player_a,f.player_b);

create function arcade_private.v81_block_can_edit(world_id uuid, world_owner uuid, editor uuid)
returns boolean language sql stable set search_path='' as $$
  select exists(select 1 from arcade_private.v81_block_editors e
    join arcade_private.friendships f on f.reference=e.connection and f.accepted
    join public.arcade_profiles p on p.id=world_owner
    where e.world=world_id and e.player=editor
      and world_owner in (f.player_a,f.player_b) and editor in (f.player_a,f.player_b)
      and coalesce(p.banned_until<=now(),true) and not arcade_private.v7_blocked(world_owner,editor))
$$;
revoke all on function arcade_private.v81_block_can_edit(uuid,uuid,uuid) from public,anon,authenticated;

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
        select x.id,x.name,x.biome,x.owner_id=who as mine,
          case when x.owner_id=who then jsonb_array_length(roster.editors)>0 else true end as shared,
          p.username as owner,roster.editors
        from arcade_private.v81_block_worlds x join public.arcade_profiles p on p.id=x.owner_id
        cross join lateral (
          select coalesce(jsonb_agg(jsonb_build_object('ref',e.connection,'name',m.username) order by m.username),'[]') as editors
          from arcade_private.v81_block_editors e join public.arcade_profiles m on m.id=e.player
          where e.world=x.id and x.owner_id=who
        ) roster
        where x.owner_id=who or arcade_private.v81_block_can_edit(x.id,x.owner_id,who)
        order by x.name,x.id limit 60) peer));
  end if;

  if action in ('share','invite') then
    if action='share' and source_id is null then raise exception 'Choose a saved world.'; end if;
    select case when f.player_a=who then f.player_b else f.player_a end into friend
      from arcade_private.friendships f where f.reference=friend_ref and f.accepted and who in (f.player_a,f.player_b);
    if friend is null then raise exception 'Choose an available friend.'; end if;
    perform arcade_private.v7_lock_players(who,friend);
    if not exists(select 1 from arcade_private.friendships f where f.reference=friend_ref and f.accepted
      and who in (f.player_a,f.player_b) and friend in (f.player_a,f.player_b))
      or arcade_private.v7_blocked(who,friend)
      or exists(select 1 from public.arcade_profiles p where p.id=friend and p.banned_until>now()) then
      raise exception 'Choose an available friend.';
    end if;
    select * into w from arcade_private.v81_block_worlds x where x.owner_id=who
      and (case when action='share' then x.source=source_id else x.id=world_id end) for update;
    if not found then
      if action='invite' then raise exception 'Shared world unavailable.'; end if;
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
      insert into arcade_private.v81_block_worlds(owner_id,source,name,seed,biome,edits)
        values(who,source_id,btrim(layout->>'name'),(layout->>'seed')::integer,layout->>'biome',data) returning * into w;
    end if;
    if not exists(select 1 from arcade_private.v81_block_editors e where e.world=w.id and e.player=friend) then
      if (select count(*) from arcade_private.v81_block_editors e where e.world=w.id)>=3 then
        raise exception 'This world already has three invited editors.';
      end if;
      perform arcade_private.v7_social_limit(who,'block-share',12);
      insert into arcade_private.v81_block_editors(world,player,connection) values(w.id,friend,friend_ref);
    end if;
  else
    select * into w from arcade_private.v81_block_worlds x where x.id=world_id for update;
    if not found or (w.owner_id<>who and not arcade_private.v81_block_can_edit(w.id,w.owner_id,who)) then
      raise exception 'Shared world unavailable.';
    end if;
    if action='unshare' then
      if w.owner_id<>who then raise exception 'Only the world owner can revoke access.'; end if;
      delete from arcade_private.v81_block_editors e where e.world=w.id
        and (friend_ref is null or e.connection=friend_ref);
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

  if action='invite' then
    return jsonb_build_object('id',w.id,'revision',w.revision);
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
