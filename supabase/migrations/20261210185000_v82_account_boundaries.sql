begin;

create table if not exists arcade_private.v82_budget (
  player uuid references public.arcade_profiles(id) on delete cascade,
  operation text,
  started_at timestamptz not null,
  tally integer not null check (tally>0),
  primary key (player,operation)
);
create table if not exists arcade_private.v82_gift_receipts (
  actor uuid references public.arcade_profiles(id) on delete cascade,
  request_id uuid,
  payload jsonb not null,
  receipt jsonb,
  primary key (actor,request_id)
);
alter table arcade_private.v82_budget enable row level security;
alter table arcade_private.v82_gift_receipts enable row level security;
revoke all on arcade_private.v82_budget,arcade_private.v82_gift_receipts from public,anon,authenticated;

-- One row per actor and operation. The conflicting write serialises concurrent requests.
create or replace function arcade_private.v82_take_budget(who uuid, kind text, max_requests integer, window_length interval)
returns boolean language plpgsql set search_path='' as $$
begin
  insert into arcade_private.v82_budget as budget(player,operation,started_at,tally)
  values(who,kind,clock_timestamp(),1)
  on conflict(player,operation) do update set
    tally=case when budget.started_at+window_length<=clock_timestamp() then 1 else budget.tally+1 end,
    started_at=case when budget.started_at+window_length<=clock_timestamp() then clock_timestamp() else budget.started_at end
  where budget.started_at+window_length<=clock_timestamp() or budget.tally<max_requests;
  return found;
end;
$$;

create or replace function public.arcade_profile_title(title_id text)
returns void language plpgsql security definer set search_path='' as $$
declare who uuid := auth.uid();
begin
  perform public.arcade_assert_active();
  if title_id is not null and title_id not in ('captain','champion','rider','space') then
    raise exception 'Unknown title.';
  end if;
  perform 1 from public.arcade_profiles p where p.id=who for no key update;
  -- An opened account wallet owns this field. Legacy clients still call this RPC.
  if exists(select 1 from arcade_private.v8_wallets w where w.player=who) then return; end if;
  if title_id is not null and not exists(
    select 1 from public.arcade_gifts g where g.recipient_id=who and g.kind='item' and g.item=title_id
  ) then raise exception 'This title is outside your account locker.'; end if;
  update public.arcade_profiles set equipped_title=title_id where id=who;
end;
$$;

create or replace function public.arcade_rank_publish(game_id text, period text, week_start date, value integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  current_week date := date_trunc('week',now() at time zone 'UTC')::date;
  bucket date;
  lower_better boolean := game_id in ('memory','minigolf','maze');
  who uuid := auth.uid();
begin
  perform arcade_private.require_username();
  if game_id is null or game_id not in ('moto','hoops','pirate','minigolf','dino','brickbreaker','pirateCollection',
    'raredive','geoguess','higherlower','driftmasters','mtbrider','cubejump','chess','pirate-practice','snake',
    'tetris','flappy','pong','g2048','memory','maze','parkingmaster','checkers','buildbattle') then
    raise exception 'Unknown game';
  end if;
  if period is null or period not in ('weekly','all') then raise exception 'Unknown period'; end if;
  if period='weekly' and week_start is distinct from current_week then raise exception 'Week changed. Refresh the scoreboard.'; end if;
  if value is null or value not between 0 and 1000000000
    or (game_id='memory' and value<8) or (game_id='minigolf' and value<6)
    or (game_id='maze' and value<1) or (game_id='g2048' and value%4<>0)
    or (game_id='cubejump' and value>100) or (game_id='mtbrider' and value>1000)
    or (game_id='geoguess' and value>10) or (game_id='pirateCollection' and value>2)
    or (game_id='pirate-practice' and value>22) or (game_id='parkingmaster' and value>36)
    or (game_id='driftmasters' and value>47250) then
    raise exception 'Score is outside this game’s supported range.';
  end if;
  if not arcade_private.v82_take_budget(who,'rank',16,interval '1 minute') then
    raise exception 'Too many score submissions. Try again in a minute.';
  end if;
  bucket := case when period='weekly' then current_week else date '1970-01-01' end;
  insert into public.arcade_ranks as existing(player_id,game,period_start,score) values(who,game_id,bucket,value)
  on conflict(player_id,game,period_start) do update set score=excluded.score,updated_at=now()
  where (lower_better and excluded.score<existing.score) or (not lower_better and excluded.score>existing.score);
  return jsonb_build_object('ok',true);
end;
$$;

create or replace function public.arcade_token_roll()
returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.arcade_profiles; won boolean := false; limited boolean := false;
begin
  perform public.arcade_assert_active();
  select * into p from public.arcade_profiles where id=auth.uid() for update;
  if not found then raise exception 'Create a profile first'; end if;
  if p.banned_until>clock_timestamp() then raise exception 'This account is banned'; end if;
  if not p.token_blacklisted and not p.pirate_token and
    (p.last_token_roll is null or p.last_token_roll<=clock_timestamp()-interval '1 second') then
    limited:=not arcade_private.v82_take_budget(p.id,'token-roll',300,interval '24 hours');
    if not limited then
      won:=random()<1.0/137500;
      update public.arcade_profiles set last_token_roll=clock_timestamp(),pirate_token=won where id=p.id;
    end if;
  end if;
  return jsonb_build_object('won',won,'pirate_token',p.pirate_token or won,'token_blacklisted',p.token_blacklisted,'limited',limited);
end;
$$;

create or replace function public.arcade_send_gift(recipient uuid, gift_kind text, gift_amount integer, gift_item text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare target uuid; gift public.arcade_gifts; who uuid := auth.uid();
begin
  perform public.arcade_assert_active();
  if not exists(select 1 from public.arcade_profiles p where p.id=who and p.admin) then raise exception 'Admin access required'; end if;
  select id into target from public.arcade_profiles where code=recipient and (banned_until is null or banned_until<=now());
  if target is null then raise exception 'Player code not found'; end if;
  if gift_kind='coins' then
    if gift_amount is null or gift_amount not between 1 and 10000 or gift_item is not null then raise exception 'Invalid coin gift'; end if;
  elsif gift_kind='item' then
    if gift_amount is not null or gift_item is null or gift_item not in ('ocean','forest','sunset','mono','gold','ice','violet','lime',
      'captain','champion','rider','space','chestgold','chestice','chestviolet','chestgreen') then raise exception 'Invalid cosmetic gift'; end if;
  else raise exception 'Invalid gift type'; end if;
  if not arcade_private.v82_take_budget(who,'gift',20,interval '1 minute') then
    raise exception 'Too many gifts. Try again in a minute.';
  end if;
  insert into public.arcade_gifts(recipient_id,sender_id,kind,amount,item)
    values(target,who,gift_kind,gift_amount,gift_item) returning * into gift;
  if gift.sender_id=gift.recipient_id then perform arcade_private.v81_record_gift(gift); end if;
  return jsonb_build_object('id',gift.id);
end;
$$;

create or replace function public.arcade_v82_gift(player text, gift_request uuid, gift_kind text, gift_amount integer, gift_item text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  who uuid := auth.uid();
  normalized text := lower(btrim(player) collate "C");
  payload jsonb := jsonb_build_array(normalized,gift_kind,gift_amount,gift_item);
  existing arcade_private.v82_gift_receipts;
  result jsonb;
  target uuid;
begin
  perform public.arcade_assert_active();
  if not exists(select 1 from public.arcade_profiles p where p.id=who and p.admin) then raise exception 'Admin access required'; end if;
  if gift_request is null or normalized is null or length(normalized) not between 3 and 36
    or gift_kind is null or gift_kind not in ('coins','item','pirate_token')
    or length(gift_item)>32 then raise exception 'Invalid gift request.'; end if;
  insert into arcade_private.v82_gift_receipts(actor,request_id,payload)
    values(who,gift_request,payload) on conflict do nothing;
  if not found then
    select * into existing from arcade_private.v82_gift_receipts r where r.actor=who and r.request_id=gift_request;
    if existing.payload is distinct from payload then raise exception 'Gift request already used for a different gift.'; end if;
    return existing.receipt;
  end if;
  if normalized ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then target:=normalized::uuid;
  else target:=arcade_private.admin_target(normalized);
  end if;
  if gift_kind='pirate_token' then
    if gift_amount is not null or gift_item is not null then raise exception 'Invalid Pirate Token gift'; end if;
    if not arcade_private.v82_take_budget(who,'gift',20,interval '1 minute') then
      raise exception 'Too many gifts. Try again in a minute.';
    end if;
    result:=public.arcade_admin_player(target,'give','',null);
  else
    result:=public.arcade_send_gift(target,gift_kind,gift_amount,gift_item);
  end if;
  update arcade_private.v82_gift_receipts r set receipt=result where r.actor=who and r.request_id=gift_request;
  return result;
end;
$$;

revoke all on function arcade_private.v82_take_budget(uuid,text,integer,interval),
  public.arcade_v82_gift(text,uuid,text,integer,text),public.arcade_profile_title(text),
  public.arcade_rank_publish(text,text,date,integer),public.arcade_token_roll(),
  public.arcade_send_gift(uuid,text,integer,text) from public,anon,authenticated;
grant execute on function public.arcade_v82_gift(text,uuid,text,integer,text),public.arcade_profile_title(text),
  public.arcade_rank_publish(text,text,date,integer),public.arcade_token_roll(),
  public.arcade_send_gift(uuid,text,integer,text) to authenticated;

commit;
