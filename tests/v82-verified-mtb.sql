begin;
do $$
declare
  host constant uuid := 'b8200000-0000-4000-8000-000000000001';
  guest constant uuid := 'b8200000-0000-4000-8000-000000000002';
  other_player constant uuid := 'b8200000-0000-4000-8000-000000000003';
  friendship uuid;
  challenge uuid;
  public_ticket uuid;
  private_ticket uuid;
  lease uuid;
  replay jsonb := '{"version":2,"time":62,"frames":[[0,0,0,0,0,0],[62,920,0,0,0,0]]}';
begin
  insert into auth.users(id) values(host),(guest),(other_player);
  insert into public.arcade_profiles(id,username) values(host,'MTBHostTest'),(guest,'MTBGuestTest'),(other_player,'MTBOtherTest');
  insert into arcade_private.friendships(player_a,player_b,requester,accepted)
    values(host,guest,host,true) returning reference into friendship;
  assert not has_table_privilege('authenticated','arcade_private.v82_mtb_runs','select,insert,update,delete');
  assert not has_table_privilege('anon','arcade_private.v82_mtb_challenges','select,insert,update,delete');
  assert not has_function_privilege('anon','public.arcade_v82_mtb(text,text,text,uuid)','execute');
  assert not has_function_privilege('authenticated','public.arcade_v82_mtb_verify(text,uuid,uuid,uuid,integer,jsonb)','execute');
  assert has_function_privilege('service_role','public.arcade_v82_mtb_verify(text,uuid,uuid,uuid,integer,jsonb)','execute');
  assert not has_function_privilege('anon','public.arcade_mp(text,text,text,integer,jsonb)','execute');
  assert not has_function_privilege('anon','public.arcade_live(text,text,text,jsonb)','execute');
  assert has_function_privilege('authenticated','public.arcade_live(text,text,text,jsonb)','execute');

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',host::text,true);
  challenge:=(public.arcade_v82_mtb('invite','pinewood','trail',friendship)->>'id')::uuid;
  assert (public.arcade_v82_mtb('invite','pinewood','trail',friendship)->>'id')::uuid=challenge;
  begin
    perform public.arcade_v82_mtb('issue','pinewood','trail',challenge);
    assert false, 'Private race requires consent';
  exception when raise_exception then assert sqlerrm='Race unavailable.'; end;
  public_ticket:=(public.arcade_v82_mtb('issue','pinewood','trail')->>'id')::uuid;
  perform set_config('request.jwt.claim.sub',guest::text,true);
  assert public.arcade_v82_mtb('challenges')->0->>'friend'='MTBHostTest';
  assert public.arcade_v82_mtb('accept',reference=>challenge)->>'ok'='true';
  private_ticket:=(public.arcade_v82_mtb('issue','pinewood','trail',challenge)->>'id')::uuid;

  perform set_config('request.jwt.claim.sub',other_player::text,true);
  assert public.arcade_v82_mtb('challenges')='[]';
  begin
    perform public.arcade_v82_mtb('issue','pinewood','trail',challenge);
    assert false, 'Only the invited seats can ride';
  exception when raise_exception then assert sqlerrm='Race unavailable.'; end;
  execute 'reset role';
  update arcade_private.v82_mtb_runs set started_at=clock_timestamp()-interval '2 minutes'
    where id in (public_ticket,private_ticket);

  execute 'set local role service_role';
  begin
    perform public.arcade_v82_mtb_verify('claim',other_player,private_ticket);
    assert false, 'Authentication binds the ticket to the rider';
  exception when raise_exception then assert sqlerrm='Race ticket unavailable.'; end;
  lease:=(public.arcade_v82_mtb_verify('claim',guest,private_ticket)->>'lease')::uuid;
  begin
    perform public.arcade_v82_mtb_verify('finish',guest,private_ticket,gen_random_uuid(),62000,replay);
    assert false, 'Finalisation requires the current verification lease';
  exception when raise_exception then assert sqlerrm like 'Race verification expired%'; end;
  assert public.arcade_v82_mtb_verify('finish',guest,private_ticket,lease,62000,replay)->>'score'='62000';
  assert public.arcade_v82_mtb_verify('claim',guest,private_ticket)->>'score'='62000';
  lease:=(public.arcade_v82_mtb_verify('claim',host,public_ticket)->>'lease')::uuid;
  assert public.arcade_v82_mtb_verify('finish',host,public_ticket,lease,62000,replay)->>'score'='62000';
  execute 'reset role';

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',host::text,true);
  assert public.arcade_v82_mtb('challenges')->0->>'theirs'='62000';
  assert public.arcade_v82_mtb('ghost',reference=>private_ticket)->'recording'=replay;
  perform set_config('request.jwt.claim.sub',other_player::text,true);
  assert jsonb_array_length(public.arcade_v82_mtb('weekly','pinewood','trail'))=1;
  assert public.arcade_v82_mtb('all','pinewood','trail')->0->>'rider'='MTBHostTest';
  assert public.arcade_v82_mtb('ghost',reference=>public_ticket)->'recording'=replay;
  begin
    perform public.arcade_v82_mtb('ghost',reference=>private_ticket);
    assert false, 'Public rankings cannot expose private ghosts';
  exception when raise_exception then assert sqlerrm='Ghost unavailable.'; end;
  execute 'reset role';
  insert into arcade_private.v7_blocks(blocker,blocked) values(host,guest);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',host::text,true);
  assert public.arcade_v82_mtb('challenges')='[]';
end;
$$;
rollback;
