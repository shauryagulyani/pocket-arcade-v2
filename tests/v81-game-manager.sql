begin;
do $$
declare
  owner_id uuid := gen_random_uuid();
  admin_id uuid := gen_random_uuid();
  player_id uuid := gen_random_uuid();
  game jsonb := '{"game":"snake","title":"Garden Snake","description":"New practice description","category":"Puzzle","artwork":"icon","visibility":"unlisted","featured":false,"is_new":true}';
begin
  insert into auth.users(id) values(owner_id),(admin_id),(player_id);
  insert into public.arcade_profiles(id,username,owner,admin) values
    (owner_id,'LibraryOwner',true,true),(admin_id,'LibraryAdmin',false,true),(player_id,'LibraryPlayer',false,false);
  assert not has_table_privilege('anon','arcade_private.v81_game_library','select');
  assert not has_function_privilege('anon','public.arcade_v81_manage_library(text,jsonb,integer)','execute');
  execute 'set local role authenticated';
  foreach player_id in array array[admin_id,player_id] loop
    perform set_config('request.jwt.claim.sub',player_id::text,true);
    begin
      perform public.arcade_v81_manage_library('game',game);
      assert false;
    exception when raise_exception then assert sqlerrm='Owner access required.'; end;
  end loop;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  assert public.arcade_v81_manage_library('game',game)#>>'{games,snake,title}'='Garden Snake';
  begin
    perform public.arcade_v81_manage_library('game',game);
    assert false;
  exception when raise_exception then assert sqlerrm='The game settings changed. Reload and try again.'; end;
  assert public.arcade_v81_manage_library('game',game || '{"visibility":"paused"}',1)#>>'{games,snake,revision}'='2';
  begin
    perform public.arcade_v81_manage_library('game',game || '{"game":"missing"}');
    assert false;
  exception when check_violation then null; end;
  assert public.arcade_v81_manage_library('maintenance','{"active":true,"message":"Online tune-up"}')#>>'{maintenance,active}'='true';

  execute 'set local role anon';
  assert public.arcade_v81_library()#>>'{maintenance,message}'='Online tune-up';
  assert public.arcade_v81_library()#>>'{games,snake,visibility}'='paused';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',player_id::text,true);
  begin
    perform public.arcade_inbox();
    assert false;
  exception when raise_exception then assert sqlerrm='Pocket Arcade online is temporarily in maintenance.'; end;
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  assert public.arcade_inbox()='[]'::jsonb;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  assert public.arcade_v81_manage_library('maintenance','{"active":false,"message":"Back online"}',1)#>>'{maintenance,active}'='false';
  perform set_config('request.jwt.claim.sub',player_id::text,true);
  assert public.arcade_inbox()='[]'::jsonb;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  assert jsonb_array_length(public.arcade_v81_audit('all'))=4;
end;
$$;
rollback;
