begin;

create table if not exists arcade_private.v8_bug_reports (
  id uuid primary key default gen_random_uuid(),
  author uuid references public.arcade_profiles(id) on delete set null,
  game text not null check (game ~ '^[a-zA-Z0-9-]{1,32}$'),
  category text not null check (category in ('gameplay','controls','online','appearance','other')),
  description text not null check (length(description) between 10 and 1600),
  steps text not null check (length(steps)<=1600),
  version text not null check (version ~ '^[A-Za-z0-9.+=-]{1,30}$'),
  device text check (device in ('compact','wide')),
  status text not null default 'new' check (status in ('new','investigating','confirmed','in progress','fixed','closed')),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);
create index if not exists v8_bug_reports_author on arcade_private.v8_bug_reports (author,created_at desc);
create index if not exists v8_bug_reports_status on arcade_private.v8_bug_reports (status,updated_at desc);
create index if not exists v8_bug_reports_updated on arcade_private.v8_bug_reports (updated_at desc);
create table if not exists arcade_private.v8_bug_audit (
  id bigint generated always as identity primary key,
  report uuid not null references arcade_private.v8_bug_reports(id),
  actor uuid references public.arcade_profiles(id) on delete set null,
  previous_status text not null,
  new_status text not null,
  reason text not null check (length(reason) between 3 and 250),
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists v8_bug_audit_report on arcade_private.v8_bug_audit (report,created_at desc);
alter table arcade_private.v8_bug_reports enable row level security;
alter table arcade_private.v8_bug_audit enable row level security;
revoke all on arcade_private.v8_bug_reports,arcade_private.v8_bug_audit from public,anon,authenticated;

create or replace function public.arcade_v8_report(
  action text default 'mine', report_id uuid default null, fields jsonb default '{}'
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  report arcade_private.v8_bug_reports;
  next_status text;
  reason text;
  is_owner boolean;
  listing jsonb;
begin
  perform arcade_private.require_username();
  if action is null or action not in ('mine','submit','review','status') then raise exception 'Unknown report action.'; end if;
  if jsonb_typeof(fields) is distinct from 'object' or octet_length(fields::text)>16000 then raise exception 'Invalid report details.'; end if;
  select owner into is_owner from public.arcade_profiles where id=who;
  if action in ('review','status') and not coalesce(is_owner,false) then
    raise exception 'Owner access required.';
  end if;
  if action='submit' then
    if (fields - array['game','category','description','steps','version','device']) <> '{}'::jsonb then
      raise exception 'Invalid report details.';
    end if;
    perform arcade_private.v7_lock_players(who,who);
    perform arcade_private.v7_social_limit(who,'bug-report',8);
    insert into arcade_private.v8_bug_reports (author,game,category,description,steps,version,device) values
      (who,fields->>'game',fields->>'category',btrim(fields->>'description'),btrim(coalesce(fields->>'steps','')),fields->>'version',fields->>'device')
      returning * into report;
    return jsonb_build_object('id',report.id,'status',report.status);
  elsif action='status' then
    next_status := fields->>'status';
    reason := btrim(fields->>'reason');
    if next_status is null or next_status not in ('new','investigating','confirmed','in progress','fixed','closed')
      or reason is null or length(reason) not between 3 and 250 then raise exception 'Choose a status and give a short reason.'; end if;
    select * into report from arcade_private.v8_bug_reports where id=report_id for update;
    if not found then raise exception 'Report unavailable.'; end if;
    if report.status<>next_status then
      update arcade_private.v8_bug_reports set status=next_status,updated_at=clock_timestamp() where id=report_id;
      insert into arcade_private.v8_bug_audit (report,actor,previous_status,new_status,reason)
        values (report_id,who,report.status,next_status,reason);
    end if;
    return jsonb_build_object('id',report_id,'status',next_status);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'game',r.game,'category',r.category,'description',r.description,
    'steps',r.steps,'version',r.version,'device',r.device,'status',r.status,'updatedAt',r.updated_at,
    'username',case when action='review' then p.username end) order by r.updated_at desc),'[]')
    into listing
  from (select * from arcade_private.v8_bug_reports x where action='review' or x.author=who
    order by x.updated_at desc,x.id limit 60) r
  left join public.arcade_profiles p on p.id=r.author;
  return listing;
end;
$$;

revoke all on function public.arcade_v8_report(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.arcade_v8_report(text,uuid,jsonb) to authenticated;

commit;
