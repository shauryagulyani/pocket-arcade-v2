-- Restore the repository V8.1 RPC bodies. Revert the V8.2 frontend first.
-- Preserve gift receipts, balances, audit rows and rate counters.
begin;

create or replace function public.arcade_profile_title(title_id text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.arcade_assert_active();
  if title_id is not null and title_id not in ('captain','champion','rider','space') then
    raise exception 'Unknown title.';
  end if;
  update public.arcade_profiles set equipped_title = title_id where id = auth.uid();
end;
$$;

CREATE OR REPLACE FUNCTION public.arcade_rank_publish(game_id text, period text, week_start date, value integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare current_week date := date_trunc('week',now() at time zone 'UTC')::date;
        bucket date; lower_better boolean; uid uuid := auth.uid();
begin
  perform arcade_private.require_username();
  if game_id is null or game_id not in ('moto','hoops','pirate','minigolf','dino','brickbreaker','pirateCollection','raredive','geoguess','higherlower','driftmasters','mtbrider','cubejump','chess','pirate-practice','snake','tetris','flappy','pong','g2048','memory','maze','parkingmaster','checkers','buildbattle') then raise exception 'Unknown game'; end if;
  if period is null or period not in ('weekly','all') then raise exception 'Unknown period'; end if;
  if period='weekly' and week_start is distinct from current_week then raise exception 'Week changed. Refresh the scoreboard.'; end if;
  bucket := case when period='weekly' then current_week else date '1970-01-01' end;
  lower_better := game_id in ('memory','minigolf','maze');
  if value is null or value not between 0 and 1000000000 or (lower_better and value=0) then raise exception 'Invalid score'; end if;
  if (game_id='cubejump' and value>100) or (game_id='mtbrider' and value>1000) or (game_id='geoguess' and value>10) or (game_id='pirateCollection' and value>2) or (game_id='pirate-practice' and value>22) then raise exception 'Score exceeds game limit'; end if;
  insert into public.arcade_ranks as existing(player_id,game,period_start,score) values(uid,game_id,bucket,value)
  on conflict(player_id,game,period_start) do update set score=excluded.score,updated_at=now()
  where (lower_better and excluded.score<existing.score) or (not lower_better and excluded.score>existing.score);
  return jsonb_build_object('ok',true);
end;$function$;

create or replace function public.arcade_token_roll() returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.arcade_profiles; won boolean:=false;
begin
 perform public.arcade_assert_active();
 select * into p from public.arcade_profiles where id=auth.uid() for update;
 if not found then raise exception 'Create a profile first'; end if;
 if p.banned_until>now() then raise exception 'This account is banned'; end if;
 if not p.token_blacklisted and not p.pirate_token and (p.last_token_roll is null or p.last_token_roll <= clock_timestamp()-interval '1 second') then
  won := random()<1.0/137500;
  update public.arcade_profiles set last_token_roll=clock_timestamp(),pirate_token=won where id=p.id;
 end if;
 return jsonb_build_object('won',won,'pirate_token',p.pirate_token or won,'token_blacklisted',p.token_blacklisted);
end;$$;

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

revoke all on function public.arcade_v82_gift(text,uuid,text,integer,text) from public,anon,authenticated;
commit;
