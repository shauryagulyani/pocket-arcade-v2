begin;
-- Run in the Supabase SQL editor as the project owner. Run once (safe to rerun).
-- Only the following functions are exposed; tables have no client write privileges.
create table if not exists public.arcade_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  code uuid unique not null default gen_random_uuid(),
  admin boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.arcade_gifts (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.arcade_profiles(id) on delete cascade,
  sender_id uuid not null references public.arcade_profiles(id) on delete cascade,
  kind text not null check (kind in ('coins','item')),
  amount integer,
  item text,
  created_at timestamptz not null default now(),
  check ((kind='coins' and amount is not null and amount between 1 and 10000 and item is null) or (kind='item' and amount is null and item is not null and item in ('ocean','forest','sunset','mono','gold','ice','violet','lime','captain','champion','rider','space','chestgold','chestice','chestviolet','chestgreen')))
);
alter table public.arcade_profiles enable row level security;
alter table public.arcade_gifts enable row level security;
revoke all on public.arcade_profiles, public.arcade_gifts from public, anon, authenticated;
create index if not exists arcade_gifts_recipient_idx on public.arcade_gifts(recipient_id,created_at);

create or replace function public.arcade_profile() returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.arcade_profiles;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  insert into public.arcade_profiles(id) values(auth.uid()) on conflict(id) do nothing;
  select * into p from public.arcade_profiles where id=auth.uid();
  return jsonb_build_object('code',p.code,'admin',p.admin);
end;$$;

create or replace function public.arcade_inbox() returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'kind',g.kind,'amount',g.amount,'item',g.item) order by g.created_at) from public.arcade_gifts g where g.recipient_id=auth.uid()),'[]'::jsonb);
end;$$;

create or replace function public.arcade_send_gift(recipient uuid, gift_kind text, gift_amount integer, gift_item text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare target uuid; gid uuid;
begin
  if auth.uid() is null or not exists(select 1 from public.arcade_profiles p where p.id=auth.uid() and p.admin) then raise exception 'Admin access required'; end if;
  select id into target from public.arcade_profiles where code=recipient;
  if target is null then raise exception 'Player code not found'; end if;
  if gift_kind='coins' then
    if gift_amount is null or gift_amount not between 1 and 10000 or gift_item is not null then raise exception 'Invalid coin gift'; end if;
  elsif gift_kind='item' then
    if gift_amount is not null or gift_item is null or gift_item not in ('ocean','forest','sunset','mono','gold','ice','violet','lime','captain','champion','rider','space','chestgold','chestice','chestviolet','chestgreen') then raise exception 'Invalid cosmetic gift'; end if;
  else raise exception 'Invalid gift type'; end if;
  insert into public.arcade_gifts(recipient_id,sender_id,kind,amount,item) values(target,auth.uid(),gift_kind,gift_amount,gift_item) returning id into gid;
  return jsonb_build_object('id',gid);
end;$$;
revoke execute on function public.arcade_profile(), public.arcade_inbox(), public.arcade_send_gift(uuid,text,integer,text) from public, anon;
grant execute on function public.arcade_profile(), public.arcade_inbox(), public.arcade_send_gift(uuid,text,integer,text) to authenticated;
-- Run AFTER setup.sql. No public player IDs, gift codes, or user-entered names.
-- Casual browser-reported scores, not anti-cheat verified.
create table if not exists public.arcade_ranks (
  player_id uuid not null references public.arcade_profiles(id) on delete cascade,
  game text not null,
  period_start date not null,
  score integer not null check (score between 0 and 1000000000),
  updated_at timestamptz not null default now(),
  primary key(player_id,game,period_start)
);
alter table public.arcade_ranks enable row level security;
revoke all on public.arcade_ranks from public, anon, authenticated;
create index if not exists arcade_rank_lookup on public.arcade_ranks(game,period_start,score);

create or replace function public.arcade_rank_publish(game_id text, period text, week_start date, value integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare current_week date := date_trunc('week',now() at time zone 'UTC')::date;
        bucket date; lower_better boolean; uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in required'; end if;
  if game_id is null or game_id not in ('moto','hoops','pirate','minigolf','dino','brickbreaker','pirateCollection','raredive','geoguess','higherlower','driftmasters','mtbrider','cubejump','chess','pirate-practice','snake','tetris','flappy','pong','g2048','memory','maze') then raise exception 'Unknown game'; end if;
  if period is null or period not in ('weekly','all') then raise exception 'Unknown period'; end if;
  if period='weekly' and week_start is distinct from current_week then raise exception 'Week changed. Refresh the scoreboard.'; end if;
  bucket := case when period='weekly' then current_week else date '1970-01-01' end;
  lower_better := game_id in ('memory','minigolf','maze');
  if value is null or value not between 0 and 1000000000 or (lower_better and value=0) then raise exception 'Invalid score'; end if;
  if (game_id='cubejump' and value>100) or (game_id='mtbrider' and value>1000) or (game_id='geoguess' and value>10) or (game_id='pirateCollection' and value>2) or (game_id='pirate-practice' and value>22) then raise exception 'Score exceeds game limit'; end if;
  insert into public.arcade_profiles(id) values(uid) on conflict(id) do nothing;
  insert into public.arcade_ranks as existing(player_id,game,period_start,score) values(uid,game_id,bucket,value)
  on conflict(player_id,game,period_start) do update set score=excluded.score,updated_at=now()
  where (lower_better and excluded.score<existing.score) or (not lower_better and excluded.score>existing.score);
  return jsonb_build_object('ok',true);
end;$$;

create or replace function public.arcade_rank_list(game_id text, period text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare bucket date; lower_better boolean;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  if period is null or period not in ('weekly','all') then raise exception 'Unknown period'; end if;
  bucket:=case when period='weekly' then date_trunc('week',now() at time zone 'UTC')::date else date '1970-01-01' end;
  lower_better:=game_id in ('memory','minigolf','maze');
  return coalesce((select jsonb_agg(jsonb_build_object('alias',q.alias,'score',q.score) order by q.sortscore,q.updated_at,q.alias) from (
    select 'Player-'||upper(substr(md5(r.player_id::text),1,10)) as alias,r.score,r.updated_at,
           case when lower_better then r.score else -r.score end as sortscore
    from public.arcade_ranks r where r.game=game_id and r.period_start=bucket
    order by sortscore,r.updated_at,alias limit 50
  ) q),'[]'::jsonb);
end;$$;
revoke execute on function public.arcade_rank_publish(text,text,date,integer),public.arcade_rank_list(text,text) from public,anon;
grant execute on function public.arcade_rank_publish(text,text,date,integer),public.arcade_rank_list(text,text) to authenticated;
commit;
