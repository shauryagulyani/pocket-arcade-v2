begin;

create table if not exists arcade_private.v81_staff_roles (
  player uuid primary key references public.arcade_profiles(id) on delete cascade,
  role text not null check (role in ('admin','moderator'))
);
alter table arcade_private.v81_staff_roles enable row level security;
revoke all on arcade_private.v81_staff_roles from public,anon,authenticated;

create or replace function arcade_private.v81_require_owner()
returns uuid language plpgsql stable set search_path = '' as $$
begin
  perform arcade_private.require_username();
  if not exists (select 1 from public.arcade_profiles p where p.id=auth.uid() and p.owner) then
    raise exception 'Owner access required.';
  end if;
  return auth.uid();
end;
$$;

create or replace function public.arcade_v81_staff(
  action text default 'mine', player_code uuid default null, staff_role text default null,
  expected_role text default null, reason text default null, days integer default null, player_name text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  target public.arcade_profiles;
  managed text;
  prior text;
  note text := btrim(reason);
begin
  perform arcade_private.require_username();
  if action in ('set','suspend','lift') then perform pg_advisory_xact_lock(hashtextextended('arcade-staff-roles',0)); end if;
  if action in ('inspect','set') then perform arcade_private.v81_require_owner(); end if;
  if action in ('mine','suspend','lift') then
    select r.role into managed from arcade_private.v81_staff_roles r where r.player=who;
    if action='mine' then return jsonb_build_object('moderator',coalesce(managed='moderator',false)); end if;
    if managed is distinct from 'moderator' then raise exception 'Moderator access required.'; end if;
  elsif action is null or action not in ('inspect','set') then
    raise exception 'Unknown staff action.';
  end if;

  if action='inspect' then
    select * into target from public.arcade_profiles p where p.code=player_code;
  else
    -- Keep grants, revocations and moderation serialized for the target profile.
    select * into target from public.arcade_profiles p where p.code=player_code
      or (action in ('suspend','lift') and player_code is null
        and lower(p.username collate "C")=lower(btrim(player_name) collate "C")) for update;
  end if;
  if not found then raise exception 'Player unavailable.'; end if;
  select r.role into managed from arcade_private.v81_staff_roles r where r.player=target.id;
  prior := case when target.owner then 'owner' when target.admin and managed is distinct from 'admin' then 'protected-admin'
    else coalesce(managed,'player') end;

  if action='set' then
    if prior in ('owner','protected-admin') or target.id=who then raise exception 'This staff role is protected.'; end if;
    if staff_role is null or staff_role not in ('admin','moderator','player')
      or note is null or length(note) not between 3 and 200 then raise exception 'Choose a role and enter a reason.'; end if;
    if prior=staff_role then return jsonb_build_object('role',prior); end if;
    if prior is distinct from expected_role then raise exception 'The role changed. Refresh this player.'; end if;
    if staff_role='player' then delete from arcade_private.v81_staff_roles r where r.player=target.id;
    else
      insert into arcade_private.v81_staff_roles(player,role) values(target.id,staff_role)
      on conflict (player) do update set role=excluded.role;
    end if;
    update public.arcade_profiles p set admin=(staff_role='admin') where p.id=target.id;
    insert into public.arcade_admin_log(actor,target,action,reason)
      values(who,target.id,'staff-role',prior||' → '||staff_role||'. '||note);
    prior:=staff_role;
  elsif action in ('suspend','lift') then
    if prior<>'player' or target.id=who then raise exception 'Only regular players can be moderated.'; end if;
    if note is null or length(note) not between 3 and 200 or
      (action='suspend' and (days is null or days not between 1 and 30)) then
      raise exception 'Enter a reason and choose 1 to 30 days for a suspension.';
    end if;
    if target.banned_until>now() and not exists (
      select 1 from public.arcade_admin_log l where l.target=target.id
        and l.id=(select max(x.id) from public.arcade_admin_log x where x.target=target.id
          and x.action in ('ban','unban','moderator-suspend','moderator-lift'))
        and l.action='moderator-suspend'
    ) then raise exception 'An administrator must change this suspension.'; end if;
    if action='lift' and (target.banned_until is null or target.banned_until<=now()) then
      return jsonb_build_object('role',prior,'suspended',false);
    end if;
    update public.arcade_profiles p set
      banned_until=case when action='suspend' then now()+make_interval(days=>days) end,
      ban_reason=case when action='suspend' then note else '' end where p.id=target.id;
    insert into public.arcade_admin_log(actor,target,action,reason)
      values(who,target.id,case when action='suspend' then 'moderator-suspend' else 'moderator-lift' end,note);
    return jsonb_build_object('role',prior,'suspended',action='suspend');
  end if;
  return jsonb_build_object('role',prior);
end;
$$;

revoke all on function arcade_private.v81_require_owner(),public.arcade_v81_staff(text,uuid,text,text,text,integer,text)
  from public,anon,authenticated;
grant execute on function public.arcade_v81_staff(text,uuid,text,text,text,integer,text) to authenticated;
commit;
