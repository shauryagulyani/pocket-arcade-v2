begin;
do $$
declare
  a constant uuid := '11500000-0000-4000-8000-000000000001';
  b constant uuid := '11500000-0000-4000-8000-000000000002';
  c constant uuid := '11500000-0000-4000-8000-000000000003';
  reference uuid;
  code text;
  state jsonb;
begin
  insert into auth.users(id) values (a),(b),(c);
  insert into public.arcade_profiles(id,username) values (a,'ActivityA'),(b,'ActivityB'),(c,'ActivityC');
  insert into arcade_private.friendships(player_a,player_b,requester,accepted) values (a,b,a,true),(a,c,a,true);
  select f.reference into reference from arcade_private.friendships f where f.player_a=a and f.player_b=b;
  insert into public.arcade_gifts(recipient_id,sender_id,kind,item) values (b,a,'item','ice');
  insert into arcade_private.v7_rewards(player,reward,xp) values (b,'achievement:duo',50);
  insert into public.arcade_mp_rooms(game,host_id,guest_id,visibility,started,shootout_rounds)
    values ('shootout',a,b,'invite',true,1) returning arcade_mp_rooms.code into code;
  assert not has_table_privilege('authenticated','arcade_private.v8_activity_privacy','select,insert,update,delete');
  assert not has_function_privilege('anon','public.arcade_v8_activity(text,jsonb,uuid,boolean)','execute');

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform public.arcade_mp('move',code,expected_version=>0,move_data=>'{"ms":650}');
  assert public.arcade_v8_activity()->'feed'='[]'::jsonb;
  assert public.arcade_v8_activity('favourite',reference=>reference,enabled=>true)->'friends'->0->>'favourite'='true';

  perform set_config('request.jwt.claim.sub',b::text,true);
  perform public.arcade_mp('move',code,expected_version=>1,move_data=>'{"ms":123}');
  perform public.arcade_rank_publish('moto','all',date '2026-12-06',100);
  assert public.arcade_v8_activity()->'recent'->0->>'username'='ActivityA';
  perform public.arcade_v8_activity('sharing','["achievement","record","cosmetic","match"]');
  assert public.arcade_v8_activity()->'feed'='[]'::jsonb;

  perform set_config('request.jwt.claim.sub',a::text,true);
  state := public.arcade_v8_activity();
  assert jsonb_array_length(state->'feed')=4;
  assert state->'feed' @> '[{"username":"ActivityB","kind":"achievement"},{"username":"ActivityB","kind":"record"},
    {"username":"ActivityB","kind":"cosmetic"},{"username":"ActivityB","kind":"match","result":"loss"}]';
  assert state->'recent'->0->>'username'='ActivityB';

  perform set_config('request.jwt.claim.sub',c::text,true);
  assert public.arcade_v8_activity()->'feed'='[]'::jsonb;
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform public.arcade_v8_activity('sharing','["achievement"]');
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert jsonb_array_length(public.arcade_v8_activity()->'feed')=1;
  perform public.arcade_v7_social('block',reference=>reference);
  state := public.arcade_v8_activity();
  assert state->'recent'='[]'::jsonb and state->'feed'='[]'::jsonb;
  assert jsonb_array_length(state->'friends')=1 and state->'friends'->0->>'favourite'='false';
end;
$$;
rollback;
