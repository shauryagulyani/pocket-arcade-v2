begin;

create table if not exists arcade_private.v7_saves (
  player uuid primary key references public.arcade_profiles(id) on delete cascade,
  revision integer not null check (revision>0),
  updated_at timestamptz not null default clock_timestamp(),
  payload jsonb not null
);
alter table arcade_private.v7_saves enable row level security;
revoke all on arcade_private.v7_saves from public, anon, authenticated;

create or replace function public.arcade_v7_save(
  action text default 'get', payload jsonb default null, expected_revision integer default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  result arcade_private.v7_saves;
  game_state record;
begin
  perform public.arcade_assert_active();
  if not exists (select 1 from public.arcade_profiles where id=who) then raise exception 'Create an online profile first.'; end if;
  if action='put' then
    if expected_revision is null or expected_revision<0 or jsonb_typeof($2) is distinct from 'object'
      or octet_length($2::text)>65536 or $2->'format' is distinct from '1'::jsonb
      or jsonb_typeof($2->'games') is distinct from 'object' then
      raise exception 'Invalid Pocket Arcade save.';
    end if;
    if ($2 - array['format','games']) <> '{}'::jsonb
      or (($2->'games') - array['motoLevel','g2048','parkingmaster','pirate-practice']) <> '{}'::jsonb then
      raise exception 'Invalid Pocket Arcade save.';
    end if;

    for game_state in select key,value from jsonb_each($2->'games') loop
      if (case game_state.key
        when 'motoLevel' then jsonb_typeof(game_state.value)<>'number'
        when 'g2048' then jsonb_typeof(game_state.value)<>'object'
          or (game_state.value - array['grid','score','rewardedTile']) <> '{}'::jsonb
        when 'parkingmaster' then jsonb_typeof(game_state.value)<>'object'
          or (game_state.value - array['unlocked','stars']) <> '{}'::jsonb
        when 'pirate-practice' then jsonb_typeof(game_state.value)<>'object'
          or (game_state.value - array['opens','counts','week','animations','popups','events']) <> '{}'::jsonb
        else true end) then
        raise exception 'Invalid game data.';
      end if;
    end loop;

    if expected_revision=0 then
      insert into arcade_private.v7_saves (player,revision,payload) values (who,1,$2)
        on conflict (player) do nothing returning * into result;
    else
      update arcade_private.v7_saves s
        set revision=s.revision+1,payload=$2,updated_at=clock_timestamp()
        where s.player=who and s.revision=expected_revision returning * into result;
    end if;
    if not found then raise exception 'Your cloud save changed. Refresh it before saving again.'; end if;
  elsif action='get' then
    select * into result from arcade_private.v7_saves s where s.player=who;
  else
    raise exception 'Unknown save action.';
  end if;

  return jsonb_build_object('revision',coalesce(result.revision,0),'updatedAt',result.updated_at,'payload',result.payload);
end;
$$;

revoke all on function public.arcade_v7_save(text,jsonb,integer) from public, anon, authenticated;
grant execute on function public.arcade_v7_save(text,jsonb,integer) to authenticated;

commit;
