begin;

create table if not exists arcade_private.v8_save_preferences (
  player uuid primary key references public.arcade_profiles(id) on delete cascade,
  payload jsonb not null
);

alter table arcade_private.v8_save_preferences enable row level security;
revoke all on arcade_private.v8_save_preferences from public, anon, authenticated;

create or replace function public.arcade_v8_save(
  action text default 'get', payload jsonb default null, expected_revision integer default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  player_id uuid := auth.uid();
  preferences jsonb;
  game_save jsonb;
  list_key text;
begin
  perform public.arcade_assert_active();
  if player_id is null then raise exception 'Sign in first.'; end if;

  if action = 'get' then
    -- Both subqueries share a snapshot so the preferences agree with the game revision.
    if not exists (select 1 from public.arcade_profiles where id = player_id) then
      raise exception 'Create an online profile first.';
    end if;
    select jsonb_build_object('revision',coalesce(s.revision,0),'updatedAt',s.updated_at,'payload',s.payload), p.payload
      into game_save, preferences
      from (select player_id as id) current_player
      left join arcade_private.v7_saves s on s.player = current_player.id
      left join arcade_private.v8_save_preferences p on p.player = current_player.id;
  elsif action = 'put' then
    preferences := payload->'preferences';
    if jsonb_typeof(payload) is distinct from 'object'
      or (payload - array['format','games','preferences']) <> '{}'::jsonb
      or payload->'format' is distinct from '2'::jsonb
      or jsonb_typeof(preferences) is distinct from 'object'
      or octet_length(preferences::text) > 16384
      or (preferences - array['theme','accent','sound','hiddenGames','favourites','recent','buildControls']) <> '{}'::jsonb
      or jsonb_typeof(preferences->'theme') is distinct from 'string'
      or preferences->>'theme' not in ('purple','ocean','sunset','forest','light','mono','shop-ocean','shop-forest','shop-sunset','shop-mono')
      or jsonb_typeof(preferences->'accent') is distinct from 'string'
      or (preferences->>'accent') !~ '^(#[0-9a-fA-F]{6})?$'
      or jsonb_typeof(preferences->'sound') is distinct from 'boolean'
    then raise exception 'Invalid arcade preferences.'; end if;

    if preferences ? 'buildControls' and (
      jsonb_typeof(preferences->'buildControls') is distinct from 'object'
      or ((preferences->'buildControls') - array['keyboard','controller']) <> '{}'::jsonb
      or jsonb_typeof(preferences#>'{buildControls,keyboard,binds}') is distinct from 'object'
      or jsonb_typeof(preferences#>'{buildControls,controller,binds}') is distinct from 'object'
    ) then raise exception 'Invalid Build Battle bindings.'; end if;

    foreach list_key in array array['hiddenGames','favourites','recent'] loop
      if jsonb_typeof(preferences->list_key) is distinct from 'array' then
        raise exception 'Invalid arcade game list.';
      end if;
      if jsonb_array_length(preferences->list_key) > 50 or exists (
        select 1 from jsonb_array_elements(preferences->list_key) as entry(value)
          where jsonb_typeof(value) <> 'string' or (value #>> '{}') !~ '^[a-z0-9-]{1,32}$'
      ) then raise exception 'Invalid arcade game list.'; end if;
    end loop;

    -- V7 validates game payloads and atomically checks the revision. A conflict
    -- rolls back the whole write, including the preferences.
    game_save := public.arcade_v7_save('put', jsonb_build_object('format',1,'games',payload->'games'), expected_revision);
    insert into arcade_private.v8_save_preferences (player,payload) values (player_id,preferences)
      on conflict (player) do update set payload = excluded.payload;
  else
    raise exception 'Unknown save action.';
  end if;

  if preferences is not null then
    game_save := jsonb_set(game_save, '{payload}', (game_save->'payload') ||
      jsonb_build_object('format',2,'preferences',preferences));
  end if;
  return game_save;
end;
$$;

revoke all on function public.arcade_v8_save(text,jsonb,integer) from public, anon, authenticated;
grant execute on function public.arcade_v8_save(text,jsonb,integer) to authenticated;

commit;
