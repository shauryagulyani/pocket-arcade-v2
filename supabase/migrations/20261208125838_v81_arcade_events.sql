begin;

create table arcade_private.v81_events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 3 and 72),
  description text not null check (length(description) between 3 and 320),
  game text check (game in ('snake','dino','flappy','brickbreaker','cubejump','tetris','speed-trials','mtb-downhill',
    'moto','driftmasters','mtbrider','parkingmaster','street-hoops','rocket-arena','hoops','minigolf','golf-courses',
    'pong','chess','checkers','g2048','memory','higherlower','maze','geoguess','block-world','buildbattle',
    'pirate-practice','raredive','obstacle-royale')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  state text not null check (state in ('draft','scheduled','archived')),
  revision integer not null default 1,
  check (isfinite(starts_at) and isfinite(ends_at)
    and ends_at>starts_at and ends_at-starts_at<=interval '90 days')
);
alter table arcade_private.v81_events enable row level security;
revoke all on arcade_private.v81_events from public,anon,authenticated;
create index v81_events_public_time on arcade_private.v81_events(starts_at,ends_at) where state='scheduled';

create function public.arcade_v81_events()
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(e)-'state'-'revision' order by e.starts_at,e.id),'[]')
  from (select * from arcade_private.v81_events where state='scheduled'
    and ends_at>now() and starts_at<=now()+interval '30 days' order by starts_at,id limit 24) e
$$;

create function public.arcade_v81_owner_events(scope text default 'current', before_start timestamptz default null,
  before_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform arcade_private.v81_require_owner();
  if scope is null or scope not in ('current','archive') or (before_start is null)<>(before_id is null) then
    raise exception 'Invalid events filter.';
  end if;
  return (select coalesce(jsonb_agg(to_jsonb(e) order by e.starts_at desc,e.id desc),'[]')
    from (select * from arcade_private.v81_events
      where (case when scope='current' then state<>'archived' and (state='draft' or ends_at>=now())
        else state='archived' or (state='scheduled' and ends_at<now()) end)
      and (before_start is null or (starts_at,id)<(before_start,before_id))
      order by starts_at desc,id desc limit 20) e);
end;
$$;

create function public.arcade_v81_manage_event(event_id uuid, fields jsonb, expected_revision integer default 0)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  who uuid := arcade_private.v81_require_owner();
  previous arcade_private.v81_events;
  saved arcade_private.v81_events;
begin
  if jsonb_typeof(fields) is distinct from 'object' or octet_length(fields::text)>2200 then
    raise exception 'Invalid event settings.';
  end if;
  if event_id is null then
    if expected_revision is distinct from 0 then raise exception 'Invalid event revision.'; end if;
    insert into arcade_private.v81_events(title,description,game,starts_at,ends_at,state)
    values(btrim(fields->>'title'),btrim(fields->>'description'),nullif(fields->>'game',''),
      (fields->>'starts_at')::timestamptz,(fields->>'ends_at')::timestamptz,fields->>'state')
    returning * into saved;
  else
    select * into previous from arcade_private.v81_events where id=event_id for update;
    if not found then raise exception 'Event not found.'; end if;
    if previous.revision is distinct from expected_revision then raise exception 'Event changed. Reload and try again.'; end if;
    update arcade_private.v81_events set title=btrim(fields->>'title'),description=btrim(fields->>'description'),
      game=nullif(fields->>'game',''),starts_at=(fields->>'starts_at')::timestamptz,
      ends_at=(fields->>'ends_at')::timestamptz,state=fields->>'state',revision=previous.revision+1
    where id=event_id returning * into saved;
  end if;
  insert into public.arcade_admin_log(actor,target,action,reason)
    values(who,who,'event-'||saved.state,saved.title||' · '||saved.id||' · revision '||saved.revision);
  return to_jsonb(saved);
end;
$$;

revoke all on function public.arcade_v81_events(),public.arcade_v81_owner_events(text,timestamptz,uuid),
  public.arcade_v81_manage_event(uuid,jsonb,integer) from public,anon,authenticated;
grant execute on function public.arcade_v81_events() to anon,authenticated;
grant execute on function public.arcade_v81_owner_events(text,timestamptz,uuid),
  public.arcade_v81_manage_event(uuid,jsonb,integer) to authenticated;

commit;
