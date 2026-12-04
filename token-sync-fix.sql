begin;
create or replace function public.arcade_profile_v66() returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.arcade_profiles;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 insert into public.arcade_profiles(id) values(auth.uid()) on conflict(id) do nothing;
 select * into p from public.arcade_profiles where id=auth.uid();
 return jsonb_build_object('code',p.code,'admin',p.admin,'pirate_token',p.pirate_token,'token_blacklisted',p.token_blacklisted,'banned',coalesce(p.banned_until>now(),false),'ban_reason',p.ban_reason);
end;$$;
revoke all on function public.arcade_profile_v66() from public, anon, authenticated;
grant execute on function public.arcade_profile_v66() to authenticated;
commit;
