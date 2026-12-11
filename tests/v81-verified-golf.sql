begin;
do $$
begin
  -- These inputs were recorded at 120 Hz using the matching browser geometry and collision code.
  assert arcade_private.v81_golf_strokes(0,0,'[[0,0,64]]')=1,'First Light browser trace';
  assert arcade_private.v81_golf_strokes(0,1,'[[0,-698132,82],[550,1375097,6]]')=2,'Split Cedar browser trace';
  assert arcade_private.v81_golf_strokes(0,2,'[[0,876589,94],[559,1136390,8]]')=2,'Pine Needles browser trace';
  assert arcade_private.v81_golf_strokes(0,3,'[[0,0,58]]')=1,'Up the Ridge browser trace';
  assert arcade_private.v81_golf_strokes(0,4,'[[0,-440257,100],[548,1305647,14]]')=2,'Fern Run browser trace';
  assert arcade_private.v81_golf_strokes(0,5,'[[0,0,64]]')=1,'Creek Crossing browser trace';
  assert arcade_private.v81_golf_strokes(1,0,'[[0,547851,100],[548,-1721254,8]]')=2,'Dust Bowl browser trace';
  assert arcade_private.v81_golf_strokes(1,1,'[[0,955455,100]]')=1,'Switchback browser trace';
  assert arcade_private.v81_golf_strokes(1,2,'[[0,0,64]]')=1,'Red Channel browser trace';
  assert arcade_private.v81_golf_strokes(1,3,'[[0,261799,88]]')=1,'Copper Gate browser trace';
  assert arcade_private.v81_golf_strokes(1,4,'[[0,854557,98],[346,-142500,12]]')=2,'Canyon Ferry browser trace';
  assert arcade_private.v81_golf_strokes(1,5,'[[0,-702056,100],[577,-371896,14]]')=2,'Mesa Crown browser trace';
  assert arcade_private.v81_golf_strokes(2,0,'[[0,-226799,62]]')=1,'Harbour Lights browser trace';
  assert arcade_private.v81_golf_strokes(2,1,'[[0,876589,100],[520,-97784,12]]')=2,'Boardwalk browser trace';
  assert arcade_private.v81_golf_strokes(2,2,'[[0,698132,82],[550,-1375097,6]]')=2,'Tidepool browser trace';
  assert arcade_private.v81_golf_strokes(2,3,'[[180,-942000,94],[723,-2704815,6]]')=2,'Beacon Turn browser trace';
  assert arcade_private.v81_golf_strokes(2,4,'[[0,-432408,78]]')=1,'Night Ferry browser trace';
  assert arcade_private.v81_golf_strokes(2,5,'[[0,-872665,98],[492,-2892728,98]]')=2,'Last Lantern browser trace';
  assert arcade_private.v81_golf_strokes(0,5,
    '[[0,-200000,100],[720,-200000,100],[1440,-200000,100],[2160,-200000,100],[2880,-200000,100],[3600,-200000,100]]')=12,
    'Water penalties count toward the stroke limit';
end;
$$;

do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  friend uuid;
  room uuid;
  value jsonb;
begin
  insert into auth.users(id) values(a),(b),(outsider);
  insert into public.arcade_profiles(id,username) values(a,'GolfProofHost'),(b,'GolfProofFriend'),(outsider,'GolfProofOther');
  insert into arcade_private.friendships(player_a,player_b,requester,accepted) values(least(a,b),greatest(a,b),a,true)
    returning reference into friend;
  assert not has_function_privilege('anon','public.arcade_v81_golf_score(uuid,integer,jsonb)','execute');
  assert not has_function_privilege('authenticated','arcade_private.v81_golf_strokes(integer,integer,jsonb)','execute');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',a::text,true);
  value:=public.arcade_v81_golf('create-verified',course_index=>0,hole_count=>1);
  room:=(value->>'id')::uuid;
  assert value->>'verified'='true';
  perform public.arcade_v81_golf('invite',room,friend);
  perform public.arcade_v81_golf('ready',room,ready_state=>true);
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform public.arcade_v81_golf('join',room);
  perform public.arcade_v81_golf('ready',room,ready_state=>true);
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.arcade_v81_golf('start',room)->>'revision'='1';
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  begin
    perform public.arcade_v81_golf_score(room,1,'[[0,0,64]]');
    assert false;
  exception when raise_exception then assert sqlerrm='Golf room unavailable.'; end;
  perform set_config('request.jwt.claim.sub',a::text,true);
  begin
    perform public.arcade_v81_golf('score',room,turn_revision=>1,strokes=>1);
    assert false;
  exception when raise_exception then assert sqlerrm='A verified golf turn requires its shot record.'; end;
  begin
    perform public.arcade_v81_golf_score(room,1,'[[0,0,5]]');
    assert false;
  exception when raise_exception then assert sqlerrm='Finish the hole before posting the turn.'; end;
  begin
    perform public.arcade_v81_golf_score(room,1,'[[0,0,5],[0,0,64]]');
    assert false;
  exception when raise_exception then assert sqlerrm='Invalid shot record.'; end;
  begin
    perform public.arcade_v81_golf_score(room,1,'[[0,0,10000000000]]');
    assert false;
  exception when raise_exception then assert sqlerrm='Invalid shot record.'; end;
  assert public.arcade_v81_golf_score(room,1,'[[0,0,64]]')#>>'{players,0,scores,0}'='1';
  begin
    perform public.arcade_v81_golf_score(room,1,'[[0,0,64]]');
    assert false;
  exception when raise_exception then assert sqlerrm='This turn has changed. Refresh the scorecard.'; end;
  perform set_config('request.jwt.claim.sub',b::text,true);
  value:=public.arcade_v81_golf_score(room,2,'[[240,0,64]]');
  assert value->>'phase'='finished' and value#>>'{players,1,scores,0}'='1';
end;
$$;
rollback;
