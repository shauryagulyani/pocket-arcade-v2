-- Apply Stage 9.2 and 9.3 to an isolated copy of the Stage 8.3 schema first.
begin;

do $$
declare
  a constant uuid := '9b000000-0000-4000-8000-000000000001';
  b constant uuid := '9b000000-0000-4000-8000-000000000002';
  c constant uuid := '9b000000-0000-4000-8000-000000000003';
  week date := date_trunc('week',now() at time zone 'UTC')::date;
  result jsonb;
begin
  insert into auth.users(id) values (a),(b),(c);
  insert into public.arcade_profiles(id,username,admin,owner,pirate_token)
    values (a,'ProgressA',true,true,true),(b,'ProgressB',false,false,false),(c,'ProgressC',false,false,false);
  insert into arcade_private.friendships(player_a,player_b,requester,accepted) values (a,b,a,true);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.arcade_v7_progress()->>'xp'='50';
  result := public.arcade_v7_progress('claim');
  assert result->>'xp'='75' and result->>'newClaim'='true' and result->'gift'->>'amount'='30';
  assert public.arcade_v7_progress('claim')->>'newClaim'='false';
  assert jsonb_array_length(public.arcade_inbox())=1;
  assert public.arcade_v7_progress('style','neon','duo')->>'banner'='neon';
  begin
    perform public.arcade_v7_progress('style','neon','regular');
    assert false, 'Unearned title was allowed';
  exception when raise_exception then
    assert sqlerrm='Unlock that profile title first.';
  end;
  assert public.arcade_profile()->>'owner'='true' and public.arcade_profile()->>'pirate_token'='true';
  perform public.arcade_rank_publish('memory','weekly',week,12);
  begin
    perform public.arcade_rank_publish('memory','weekly',week,2);
    assert false, 'Invalid score was allowed';
  exception when raise_exception then
    assert sqlerrm like 'Score is outside%';
  end;
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform public.arcade_rank_publish('memory','weekly',week,10);
  perform public.arcade_rank_publish('memory','all',week,10);
  perform set_config('request.jwt.claim.sub',c::text,true);
  perform public.arcade_rank_publish('memory','weekly',week,9);
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.arcade_v7_rank_list('memory','weekly')->0->>'username'='ProgressC';
  result := public.arcade_v7_rank_list('memory','weekly',true);
  assert jsonb_array_length(result)=2;
  assert result->0->>'username'='ProgressB' and result->1->>'rank'='2';
  assert result->1->>'banner'='neon' and result->1->>'achievementTitle'='duo';
  assert public.arcade_v7_rank_list('memory','all',true)->0->>'username'='ProgressB';
end;
$$;
rollback;
