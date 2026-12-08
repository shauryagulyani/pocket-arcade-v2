begin;

create table if not exists arcade_private.v8_announcements (
  id uuid primary key,
  category text not null check (category in ('update','maintenance','release','event')),
  title text not null check (length(title) between 3 and 80),
  message text not null check (length(message) between 3 and 700),
  starts_at timestamptz,
  ends_at timestamptz,
  changelog boolean not null default false,
  published boolean not null default false,
  revision integer not null default 1 check (revision>=1),
  updated_at timestamptz not null default clock_timestamp(),
  check (starts_at is null or isfinite(starts_at)),
  check (ends_at is null or isfinite(ends_at)),
  check (starts_at is null or ends_at is null or starts_at<ends_at),
  check (not published or starts_at is not null)
);
create index if not exists v8_announcements_public on arcade_private.v8_announcements(starts_at desc,id) where published;
create table if not exists arcade_private.v8_announcement_audit (
  announcement uuid references arcade_private.v8_announcements(id),
  revision integer,
  actor uuid references public.arcade_profiles(id) on delete set null,
  action text not null check (action in ('save','publish','unpublish')),
  happened_at timestamptz not null default clock_timestamp(),
  primary key (announcement,revision)
);
create index if not exists v8_announcement_audit_actor on arcade_private.v8_announcement_audit(actor);
alter table arcade_private.v8_announcements enable row level security;
alter table arcade_private.v8_announcement_audit enable row level security;
revoke all on arcade_private.v8_announcements,arcade_private.v8_announcement_audit from public,anon,authenticated;

create or replace function public.arcade_v8_announcements(surface text default 'home')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if surface is null or surface not in ('home','changelog') then raise exception 'Unknown announcement surface.'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'revision',q.revision,'category',q.category,
      'title',q.title,'message',q.message,'starts_at',q.starts_at) order by q.starts_at desc,q.id),'[]'::jsonb)
    from (select a.* from arcade_private.v8_announcements a where a.published and a.starts_at<=now()
      and (case when surface='home' then a.ends_at is null or a.ends_at>now() else a.changelog end)
      order by a.starts_at desc,a.id limit (case when surface='home' then 5 else 30 end)) q);
end;
$$;

create or replace function public.arcade_v8_manage_announcements(
  action text default 'list', announcement_id uuid default null, expected_revision integer default null,
  fields jsonb default '{}'
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  entry arcade_private.v8_announcements;
  starts timestamptz;
  ends timestamptz;
begin
  perform arcade_private.require_username();
  if not exists (select 1 from public.arcade_profiles p where p.id=who and p.owner) then
    raise exception 'Owner access required.';
  end if;
  if action='list' then
    return (select coalesce(jsonb_agg(to_jsonb(a) order by a.published desc,a.updated_at desc,a.id),'[]'::jsonb)
      from (select x.* from arcade_private.v8_announcements x order by x.published desc,x.updated_at desc,x.id limit 60) a);
  end if;
  if action is null or action not in ('save','publish','unpublish') or announcement_id is null then
    raise exception 'Choose an announcement action.';
  end if;

  select * into entry from arcade_private.v8_announcements a where a.id=announcement_id for update;
  if entry.revision is distinct from expected_revision then raise exception 'This announcement changed. Reload the dashboard.'; end if;
  if action='save' then
    if entry.published then raise exception 'Unpublish this announcement before editing.'; end if;
    if jsonb_typeof(fields) is distinct from 'object' or octet_length(fields::text)>4800
      or (fields-array['category','title','message','starts_at','ends_at','changelog']) <> '{}'::jsonb
      or jsonb_typeof(fields->'title') is distinct from 'string' or jsonb_typeof(fields->'message') is distinct from 'string'
      or jsonb_typeof(fields->'changelog') is distinct from 'boolean' then raise exception 'Check the announcement details.';
    end if;
    starts := (fields->>'starts_at')::timestamptz;
    ends := (fields->>'ends_at')::timestamptz;
    if starts>=ends then raise exception 'End time must be after start time.'; end if;
    insert into arcade_private.v8_announcements(id,category,title,message,starts_at,ends_at,changelog)
      values (announcement_id,fields->>'category',btrim(fields->>'title'),btrim(fields->>'message'),starts,ends,(fields->>'changelog')::boolean)
      on conflict (id) do update set category=excluded.category,title=excluded.title,message=excluded.message,
        starts_at=excluded.starts_at,ends_at=excluded.ends_at,changelog=excluded.changelog,
        revision=v8_announcements.revision+1,updated_at=clock_timestamp()
      where v8_announcements.revision=expected_revision and not v8_announcements.published
      returning * into entry;
    if not found then raise exception 'This announcement changed. Reload the dashboard.'; end if;
  else
    if entry.id is null then raise exception 'Save the announcement first.'; end if;
    if entry.published=(action='publish') then return to_jsonb(entry); end if;
    if action='publish' and entry.ends_at<=greatest(entry.starts_at,now()) then raise exception 'Choose a future end time.'; end if;
    update arcade_private.v8_announcements a set published=(action='publish'),starts_at=coalesce(a.starts_at,now()),
      revision=a.revision+1,updated_at=clock_timestamp() where a.id=announcement_id returning * into entry;
  end if;
  insert into arcade_private.v8_announcement_audit(announcement,revision,actor,action)
    values (entry.id,entry.revision,who,action);
  return to_jsonb(entry);
end;
$$;

revoke all on function public.arcade_v8_announcements(text),public.arcade_v8_manage_announcements(text,uuid,integer,jsonb)
  from public,anon,authenticated;
grant execute on function public.arcade_v8_announcements(text) to anon,authenticated;
grant execute on function public.arcade_v8_manage_announcements(text,uuid,integer,jsonb) to authenticated;
commit;
