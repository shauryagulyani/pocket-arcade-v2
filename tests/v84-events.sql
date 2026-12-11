begin;
do $$
declare
  organizer constant uuid := 'a8410000-0000-4000-8000-000000000001';
  friend constant uuid := 'a8410000-0000-4000-8000-000000000002';
  outsider constant uuid := 'a8410000-0000-4000-8000-000000000003';
  fourth constant uuid := 'a8410000-0000-4000-8000-000000000004';
  fifth constant uuid := 'a8410000-0000-4000-8000-000000000005';
  sixth constant uuid := 'a8410000-0000-4000-8000-000000000006';
  participant uuid;
  tournament uuid;
  association uuid;
  heat_room uuid;
  code text;
  state jsonb;
begin
  insert into auth.users(id) values(organizer),(friend),(outsider),(fourth),(fifth),(sixth);
  insert into public.arcade_profiles(id,username) values(organizer,'CupHost84'),(friend,'CupFriend84'),
    (outsider,'CupOther84'),(fourth,'CupFour84'),(fifth,'CupFive84'),(sixth,'CupSix84');
  update public.arcade_profiles set owner=true where id=outsider;
  insert into arcade_private.friendships(player_a,player_b,requester,accepted)
    select organizer,v,organizer,true from unnest(array[friend,fourth,fifth,sixth]) v;
  insert into arcade_private.v8_clubs(name,tag,logo) values('Club Summit','SUM84','comet') returning id into association;
  insert into arcade_private.v8_club_members(player,club,role)
    values(organizer,association,'owner'),(friend,association,'member');
  assert not has_table_privilege('authenticated','arcade_private.v84_trophies','insert,update,delete,select');
  assert not has_function_privilege('anon','public.arcade_v84_events(text,uuid,text,text,text,timestamptz,integer,integer,boolean,text)','execute');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',friend::text,true);
  begin
    perform public.arcade_v84_events('create',course=>'gravity',label=>'Disallowed club event',opens=>clock_timestamp(),seats=>6,qualifying=>2,club_event=>true);
    assert false,'ordinary club members cannot schedule';
  exception when raise_exception then assert SQLERRM like 'A club owner or moderator%';
  end;
  assert jsonb_array_length(public.arcade_v84_club_board()->'riders')=2;
  perform set_config('request.jwt.claim.sub',organizer::text,true);
  state:=public.arcade_v84_events('create',course=>'gravity',label=>'Private Cup',opens=>clock_timestamp(),seats=>6,qualifying=>2);
  tournament:=(state->>'id')::uuid;
  code:=state->>'code';
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  assert public.arcade_v84_events('join',event_code=>code)?'error';
  begin
    perform public.arcade_v84_club_board();
    assert false,'non-members cannot read club standings';
  exception when raise_exception then assert SQLERRM like 'Join a club%';
  end;
  foreach participant in array array[friend,fourth,fifth,sixth] loop
    perform set_config('request.jwt.claim.sub',participant::text,true);
    assert public.arcade_v84_events('join',event_code=>code)->>'mine'='true';
  end loop;
  perform set_config('request.jwt.claim.sub',organizer::text,true);
  state:=public.arcade_v84_events('open',tournament);
  assert state->>'phase'='qualifier' and jsonb_array_length(state->'heats')=2;
  heat_room:=(public.arcade_v84_events('seat',tournament,bike_id=>'trail')->>'room')::uuid;
  assert public.arcade_v83_mtb_live('sync',heat_room)->>'mode'='event';
  perform set_config('request.jwt.claim.sub',friend::text,true);
  state:=public.arcade_v84_event_watch(heat_room);
  assert state->>'phase'='lobby' and not(state?'ticket') and not(state?'code');
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  begin
    perform public.arcade_v84_event_watch(heat_room);
    assert false,'outsiders cannot watch private heats';
  exception when raise_exception then assert SQLERRM like 'This tournament heat is unavailable.%';
  end;
  perform set_config('request.jwt.claim.sub',organizer::text,true);
  begin
    perform public.arcade_v84_events('advance',tournament);
    assert false,'unfinished heats cannot be advanced';
  exception when raise_exception then assert SQLERRM like 'Wait for all heats%';
  end;
  execute 'reset role';

  -- Seed official fixture finishes for both qualifying heats.
  update arcade_private.v83_mtb_rooms r set start_at=clock_timestamp()-interval '2 minutes'
    from arcade_private.v84_event_heats h where h.event=tournament and r.id=h.room;
  insert into arcade_private.v83_mtb_results(room,round,player,track,bike,start_at,finished_at,score)
    select r.id,1,m.player,r.track,'trail',r.start_at,clock_timestamp(),
      (45000+1000*row_number() over(partition by r.id order by m.player))::integer
    from arcade_private.v84_event_heats h join arcade_private.v84_event_seats m on m.room=h.room
    join arcade_private.v83_mtb_rooms r on r.id=h.room where h.event=tournament;
  execute 'set local role authenticated';
  state:=public.arcade_v84_events('advance',tournament);
  assert state->>'phase'='final' and jsonb_array_length(state->'heats')=3;
  assert (public.arcade_v84_events('seat',tournament,bike_id=>'trail')->>'room')::uuid<>heat_room;

  execute 'reset role';
  select h.room into heat_room from arcade_private.v84_event_heats h where h.event=tournament and h.round='final';
  assert (select count(*) from arcade_private.v84_event_seats m where m.room=heat_room)=4;
  update arcade_private.v83_mtb_rooms r set start_at=clock_timestamp()-interval '2 minutes' where r.id=heat_room;
  insert into arcade_private.v83_mtb_results(room,round,player,track,bike,start_at,finished_at,score)
    select r.id,1,m.player,r.track,'trail',r.start_at,clock_timestamp(),
      (46000+1000*row_number() over(order by m.player))::integer
    from arcade_private.v84_event_seats m join arcade_private.v83_mtb_rooms r on r.id=m.room where m.room=heat_room;
  execute 'set local role authenticated';
  state:=public.arcade_v84_events('advance',tournament);
  assert state->>'phase'='complete' and state->'champions'->>0='CupHost84';
  assert public.arcade_v8_season_style('equip','mtb-event-winner')->'equipped'->'badge'->>'id'='mtb-event-winner';
  assert public.arcade_v84_career()->'trophies'->0->>'title'='Private Cup';
  execute 'reset role';
  assert (select count(*) from arcade_private.v84_trophies t where t.event=tournament)=1;

  execute 'set local role authenticated';
  state:=public.arcade_v84_events('create',course=>'pinewood',label=>'Cancellation Cup',opens=>clock_timestamp(),seats=>4,qualifying=>2);
  tournament:=(state->>'id')::uuid;
  begin
    perform public.arcade_v84_event_admin('Cancellation');
    assert false,'ordinary players cannot search the tournament moderation queue';
  exception when raise_exception then assert SQLERRM like '%owner%' or SQLERRM like '%Owner%';
  end;
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  assert jsonb_array_length(public.arcade_v84_event_admin('cancellation'))=1;
  perform public.arcade_v84_event_moderate(tournament);
  assert jsonb_array_length(public.arcade_v84_event_admin('cancellation'))=0;
  assert jsonb_array_length(public.arcade_v84_audit('competition','cancellation'))=1;
end;
$$;
rollback;
