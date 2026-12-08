begin;
create table if not exists arcade_private.v81_game_library (
  game text primary key check (game in ('snake','dino','flappy','brickbreaker','cubejump','tetris','speed-trials',
    'mtb-downhill','moto','driftmasters','mtbrider','parkingmaster','street-hoops','rocket-arena','hoops','minigolf',
    'golf-courses','pong','chess','checkers','g2048','memory','higherlower','maze','geoguess','block-world','buildbattle',
    'pirate-practice','raredive','obstacle-royale')),
  title text check (title is null or length(title) between 2 and 50),
  description text check (description is null or length(description) between 2 and 180),
  category text check (category is null or category in ('Arcade','Racing','Sports','Puzzle','Building','Adventure')),
  artwork text check (artwork is null or artwork in ('default','icon')),
  visibility text not null default 'listed' check (visibility in ('listed','unlisted','paused')),
  featured boolean not null default false,
  is_new boolean not null default false,
  revision integer not null default 1
);
create table if not exists arcade_private.v81_online_maintenance (
  singleton boolean primary key default true check (singleton),
  active boolean not null,
  message text not null check (length(message) between 3 and 160),
  revision integer not null default 1
);
alter table arcade_private.v81_game_library enable row level security;
alter table arcade_private.v81_online_maintenance enable row level security;
revoke all on arcade_private.v81_game_library,arcade_private.v81_online_maintenance from public,anon,authenticated;

create or replace function public.arcade_v81_library()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('games',coalesce((select jsonb_object_agg(game,to_jsonb(g)-'game')
    from arcade_private.v81_game_library g),'{}'), 'maintenance',
    (select to_jsonb(m)-'singleton' from arcade_private.v81_online_maintenance m))
$$;

create or replace function public.arcade_v81_manage_library(
  action text, fields jsonb, expected_revision integer default 0
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := arcade_private.v81_require_owner();
  game_id text := fields->>'game';
  notice text := btrim(fields->>'message');
  expected integer := coalesce(expected_revision,-1);
  saved integer;
begin
  if jsonb_typeof(fields) is distinct from 'object' or octet_length(fields::text)>1500 then raise exception 'Invalid settings.'; end if;
  if action='game' then
    if game_id is null or jsonb_typeof(fields->'featured') is distinct from 'boolean'
      or jsonb_typeof(fields->'is_new') is distinct from 'boolean' then raise exception 'Choose a valid game.'; end if;
    perform pg_advisory_xact_lock(hashtextextended('arcade-game:'||game_id,0));
    if coalesce((select revision from arcade_private.v81_game_library g where g.game=game_id),0)<>expected then
      raise exception 'The game settings changed. Reload and try again.';
    end if;
    insert into arcade_private.v81_game_library as g(game,title,description,category,artwork,visibility,featured,is_new)
      values(game_id,nullif(btrim(fields->>'title'),''),nullif(btrim(fields->>'description'),''),
        nullif(fields->>'category',''),nullif(fields->>'artwork',''),fields->>'visibility',
        (fields->>'featured')::boolean,(fields->>'is_new')::boolean)
    on conflict(game) do update set title=excluded.title,description=excluded.description,category=excluded.category,
      artwork=excluded.artwork,visibility=excluded.visibility,featured=excluded.featured,is_new=excluded.is_new,
      revision=g.revision+1 returning revision into saved;
    insert into public.arcade_admin_log(actor,target,action,reason)
      values(who,who,'game-settings',game_id||' · '||(fields->>'visibility')||' · revision '||saved);
  elsif action='maintenance' then
    if notice is null or length(notice) not between 3 and 160
      or jsonb_typeof(fields->'active') is distinct from 'boolean' then raise exception 'Enter a maintenance message.'; end if;
    perform pg_advisory_xact_lock(hashtextextended('arcade-online-maintenance',0));
    if coalesce((select revision from arcade_private.v81_online_maintenance),0)<>expected then
      raise exception 'Maintenance settings changed. Reload and try again.';
    end if;
    insert into arcade_private.v81_online_maintenance as m(singleton,active,message)
      values(true,(fields->>'active')::boolean,notice)
    on conflict(singleton) do update set active=excluded.active,message=excluded.message,revision=m.revision+1;
    insert into public.arcade_admin_log(actor,target,action,reason)
      values(who,who,'maintenance-'||case when (fields->>'active')::boolean then 'on' else 'off' end,notice);
  else raise exception 'Unknown library action.';
  end if;
  return public.arcade_v81_library();
end;
$$;

create or replace function public.arcade_assert_active()
returns void language plpgsql security definer set search_path='' as $$
declare who uuid := auth.uid();
begin
  if who is null then raise exception 'Sign in required'; end if;
  if exists(select 1 from public.arcade_profiles where id=who and banned_until>now()) then
    raise exception 'This account is banned';
  end if;
  if exists(select 1 from arcade_private.v81_online_maintenance where active)
    and not exists(select 1 from public.arcade_profiles where id=who and (owner or admin)) then
    raise exception 'Pocket Arcade online is temporarily in maintenance.';
  end if;
end;
$$;

revoke all on function public.arcade_v81_library(),public.arcade_v81_manage_library(text,jsonb,integer),
  public.arcade_assert_active() from public,anon,authenticated;
grant execute on function public.arcade_v81_library() to anon,authenticated;
grant execute on function public.arcade_v81_manage_library(text,jsonb,integer) to authenticated;
commit;
