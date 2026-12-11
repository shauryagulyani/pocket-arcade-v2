begin;

insert into arcade_private.v8_season_cosmetics(id,kind,name,accent) values
  ('mtb-trail-circuit-badge','badge','Trail Circuit','#6ad9b0'),
  ('mtb-trail-guide-title','title','Trail Guide','#77d8ed'),
  ('mtb-switchback-frame','frame','Switchback Frame','#a0c791');

create function arcade_private.v83_appearance_owned(who uuid, item text)
returns boolean language sql stable set search_path='' as $$
  select exists (
    select 1 from arcade_private.v8_season_claims c
    join arcade_private.v8_season_rewards r on r.season=c.season and r.tier=c.tier
    where c.player=$1 and r.cosmetic=$2
  ) or (
    $2 in ('mtb-trail-circuit-badge','mtb-trail-guide-title','mtb-switchback-frame')
    and exists(select 1 from arcade_private.v7_rewards r where r.player=$1 and r.reward like 'mtb-live-weekly:%')
  )
$$;
revoke all on function arcade_private.v83_appearance_owned(uuid,text) from public,anon,authenticated;

create or replace function public.arcade_v8_season_style(
  action text default 'get', cosmetic_id text default null, slot text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  who uuid := auth.uid();
  selected arcade_private.v8_season_cosmetics;
begin
  perform arcade_private.require_username();
  if action='equip' then
    select * into selected from arcade_private.v8_season_cosmetics x
      where x.id=$2 and arcade_private.v83_appearance_owned(who,x.id);
    if not found then raise exception 'Claim this cosmetic before equipping it.'; end if;
    insert into arcade_private.v8_season_equipped(player,kind,cosmetic) values (who,selected.kind,selected.id)
      on conflict (player,kind) do update set cosmetic=excluded.cosmetic;
  elsif action='clear' then
    if slot is null or slot not in ('banner','frame','title','theme','badge') then raise exception 'Choose a cosmetic slot.'; end if;
    delete from arcade_private.v8_season_equipped e where e.player=who and e.kind=slot;
  elsif action is distinct from 'get' then raise exception 'Unknown season style action.'; end if;

  return jsonb_build_object(
    'owned',(select coalesce(jsonb_agg(to_jsonb(x) order by x.kind,x.name),'[]')
      from arcade_private.v8_season_cosmetics x where arcade_private.v83_appearance_owned(who,x.id)),
    'equipped',(select coalesce(jsonb_object_agg(e.kind,to_jsonb(x)),'{}')
      from arcade_private.v8_season_equipped e join arcade_private.v8_season_cosmetics x on x.id=e.cosmetic
      where e.player=who)
  );
end;
$$;

commit;
