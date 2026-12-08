begin;
create table if not exists arcade_private.v81_gift_audit (
  id uuid primary key,
  actor text not null,
  recipient text not null,
  action text not null check (action in ('gift-coins','gift-item')),
  amount integer,
  item text,
  created_at timestamptz not null
);
alter table arcade_private.v81_gift_audit enable row level security;
revoke all on arcade_private.v81_gift_audit from public,anon,authenticated;
create index if not exists v81_gift_audit_time on arcade_private.v81_gift_audit(created_at desc,id desc);
create index if not exists v81_admin_log_time on public.arcade_admin_log(created_at desc,id desc);

create or replace function arcade_private.v81_record_gift(g public.arcade_gifts)
returns void language sql set search_path = '' as $$
  insert into arcade_private.v81_gift_audit(id,actor,recipient,action,amount,item,created_at)
    values (g.id,arcade_private.player_name(g.sender_id),arcade_private.player_name(g.recipient_id),
      case when g.kind='coins' then 'gift-coins' else 'gift-item' end,g.amount,g.item,g.created_at)
    on conflict (id) do nothing
$$;

create or replace function arcade_private.v81_capture_gift_audit()
returns trigger language plpgsql set search_path = '' as $$
begin
  perform arcade_private.v81_record_gift(new);
  return new;
end;
$$;
drop trigger if exists v81_capture_gift_audit on public.arcade_gifts;
create trigger v81_capture_gift_audit after insert on public.arcade_gifts
for each row when (new.sender_id<>new.recipient_id) execute function arcade_private.v81_capture_gift_audit();

insert into arcade_private.v81_gift_audit(id,actor,recipient,action,amount,item,created_at)
select g.id,arcade_private.player_name(g.sender_id),arcade_private.player_name(g.recipient_id),
  case when g.kind='coins' then 'gift-coins' else 'gift-item' end,g.amount,g.item,g.created_at
from public.arcade_gifts g where g.sender_id<>g.recipient_id on conflict(id) do nothing;

create or replace function public.arcade_send_gift(recipient uuid, gift_kind text, gift_amount integer, gift_item text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare target uuid; gift public.arcade_gifts;
begin
  perform public.arcade_assert_active();
  if auth.uid() is null or not exists(select 1 from public.arcade_profiles p where p.id=auth.uid() and p.admin) then raise exception 'Admin access required'; end if;
  select id into target from public.arcade_profiles where code=recipient and (banned_until is null or banned_until<=now());
  if target is null then raise exception 'Player code not found'; end if;
  if gift_kind='coins' then
    if gift_amount is null or gift_amount not between 1 and 10000 or gift_item is not null then raise exception 'Invalid coin gift'; end if;
  elsif gift_kind='item' then
    if gift_amount is not null or gift_item is null or gift_item not in ('ocean','forest','sunset','mono','gold','ice','violet','lime','captain','champion','rider','space','chestgold','chestice','chestviolet','chestgreen') then raise exception 'Invalid cosmetic gift'; end if;
  else raise exception 'Invalid gift type'; end if;
  insert into public.arcade_gifts(recipient_id,sender_id,kind,amount,item) values(target,auth.uid(),gift_kind,gift_amount,gift_item) returning * into gift;
  if gift.sender_id=gift.recipient_id then perform arcade_private.v81_record_gift(gift); end if;
  return jsonb_build_object('id',gift.id);
end;$$;

create or replace view arcade_private.v81_audit_feed as
  select 'moderation'::text as section,'m:'||l.id as key,l.created_at,l.action,
    arcade_private.player_name(l.actor) as actor,arcade_private.player_name(l.target) as target,l.reason as detail
  from public.arcade_admin_log l
  union all
  select 'gifts','g:'||g.id,g.created_at,g.action,g.actor,g.recipient,
    case when g.amount is not null then g.amount||' coins' else g.item end
  from arcade_private.v81_gift_audit g
  union all
  select 'reports','r:'||l.id,l.created_at,'report-status',arcade_private.player_name(l.actor),r.game,
    l.previous_status||' → '||l.new_status||'. '||l.reason
  from arcade_private.v8_bug_audit l join arcade_private.v8_bug_reports r on r.id=l.report
  union all
  select 'announcements','a:'||l.announcement||':'||l.revision,l.happened_at,'announcement-'||l.action,
    arcade_private.player_name(l.actor),a.title,'Revision '||l.revision
  from arcade_private.v8_announcement_audit l join arcade_private.v8_announcements a on a.id=l.announcement;
revoke all on arcade_private.v81_audit_feed from public,anon,authenticated;

create or replace function public.arcade_v81_audit(
  filter text default 'all', before_time timestamptz default null, before_key text default null
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform arcade_private.v81_require_owner();
  if filter is null or filter not in ('all','moderation','gifts','reports','announcements')
    or (before_time is null)<>(before_key is null) or length(before_key)>90 then raise exception 'Invalid audit filter.'; end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(page) order by page.created_at desc,page.key desc),'[]')
    from (select f.* from arcade_private.v81_audit_feed f
      where (filter='all' or f.section=filter) and (before_time is null or (f.created_at,f.key)<(before_time,before_key))
      order by f.created_at desc,f.key desc limit 25) page);
end;
$$;
revoke all on function arcade_private.v81_record_gift(public.arcade_gifts),arcade_private.v81_capture_gift_audit(),
  public.arcade_v81_audit(text,timestamptz,text),public.arcade_send_gift(uuid,text,integer,text) from public,anon,authenticated;
grant execute on function public.arcade_v81_audit(text,timestamptz,text),public.arcade_send_gift(uuid,text,integer,text) to authenticated;
commit;
