begin;
do $$
declare
  host constant uuid := '81100000-0000-4000-8000-000000000001';
  friend_ids uuid[] := array['81100000-0000-4000-8000-000000000002','81100000-0000-4000-8000-000000000003',
    '81100000-0000-4000-8000-000000000004','81100000-0000-4000-8000-000000000005']::uuid[];
  refs uuid[] := array[]::uuid[];
  ref uuid;
  room_id uuid;
  state jsonb;
  i integer;
begin
  insert into auth.users(id) select unnest(array_prepend(host,friend_ids));
  insert into public.arcade_profiles(id,username) values(host,'FourGolfHost');
  for i in 1..4 loop
    insert into public.arcade_profiles(id,username) values(friend_ids[i],'FourGolfFriend'||i);
    insert into arcade_private.friendships(player_a,player_b,requester,accepted)
      values(host,friend_ids[i],host,true) returning reference into ref;
    refs:=array_append(refs,ref);
  end loop;
  assert has_function_privilege('authenticated','public.arcade_v81_golf(text,uuid,uuid,integer,integer,boolean,integer,integer)','execute');
  assert not has_function_privilege('anon','public.arcade_v81_golf(text,uuid,uuid,integer,integer,boolean,integer,integer)','execute');
  assert not has_table_privilege('authenticated','arcade_private.v81_golf_cards','select,insert,update,delete');
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',host::text,true);
  state := public.arcade_v81_golf('create',course_index=>0,hole_count=>1);
  room_id := (state->>'id')::uuid;
  for i in 1..3 loop perform public.arcade_v81_golf('invite',room_id,refs[i]); end loop;
  begin
    perform public.arcade_v81_golf('invite',room_id,refs[4]);
    assert false,'Room must cap at four reserved seats';
  exception when raise_exception then assert sqlerrm='All four golf seats are reserved.';
  end;
  perform set_config('request.jwt.claim.sub',friend_ids[4]::text,true);
  begin
    perform public.arcade_v81_golf('get',room_id);
    assert false,'Outsiders cannot view private rooms';
  exception when raise_exception then assert sqlerrm='Golf room unavailable.';
  end;
  for i in 1..3 loop
    perform set_config('request.jwt.claim.sub',friend_ids[i]::text,true);
    perform public.arcade_v81_golf('join',room_id);
    perform public.arcade_v81_golf('ready',room_id,ready_state=>true);
  end loop;
  perform set_config('request.jwt.claim.sub',host::text,true);
  perform public.arcade_v81_golf('ready',room_id,ready_state=>true);
  state := public.arcade_v81_golf('start',room_id);
  assert state->>'phase'='play' and jsonb_array_length(state->'players')=4;
  perform set_config('request.jwt.claim.sub',friend_ids[1]::text,true);
  begin
    perform public.arcade_v81_golf('score',room_id,turn_revision=>1,strokes=>2);
    assert false,'The guest is out of turn';
  exception when raise_exception then assert sqlerrm='This turn has changed. Refresh the scorecard.';
  end;
  perform set_config('request.jwt.claim.sub',host::text,true);
  perform public.arcade_v81_golf('score',room_id,turn_revision=>1,strokes=>3);
  begin
    perform public.arcade_v81_golf('score',room_id,turn_revision=>1,strokes=>3);
    assert false,'One turn may only be recorded once';
  exception when raise_exception then assert sqlerrm='This turn has changed. Refresh the scorecard.';
  end;
  for i in 1..3 loop
    perform set_config('request.jwt.claim.sub',friend_ids[i]::text,true);
    state := public.arcade_v81_golf('score',room_id,turn_revision=>i+1,strokes=>i);
  end loop;
  assert state->>'phase'='finished';
  assert state->'players'->1->'scores'='[1]'::jsonb;
  assert state->'players'->3->'scores'='[3]'::jsonb;
  assert public.arcade_v7_progress()->>'xp'='50','Existing friend reward remains, golf scores grant no XP';
end;
$$;
rollback;
