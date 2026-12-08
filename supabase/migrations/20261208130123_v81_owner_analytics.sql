begin;

create index if not exists v81_profiles_created on public.arcade_profiles(created_at);
create index if not exists v81_wallets_opened on arcade_private.v8_wallets(opened_at);
create index if not exists v81_shop_spending_time on arcade_private.v8_wallet_entries(created_at) where item is not null;

create function public.arcade_v81_owner_analytics(days integer default 7)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  today date := (now() at time zone 'UTC')::date;
  start_date date;
  cutoff timestamptz;
begin
  perform arcade_private.v81_require_owner();
  if days is null or days not in (7,14) then raise exception 'Choose a 7 or 14 day reporting window.'; end if;
  start_date := today-days+1;
  cutoff := start_date::timestamp at time zone 'UTC';
  return (
    with records as (
      select (created_at at time zone 'UTC')::date as day, count(*) as profiles,
        0::bigint as wallets, 0::bigint as matches, 0::bigint as gifts, 0::bigint as spent
        from public.arcade_profiles where created_at>=cutoff group by 1
      union all
      select (opened_at at time zone 'UTC')::date,0,count(*),0,0,0
        from arcade_private.v8_wallets where opened_at>=cutoff group by 1
      union all
      select (finished_at at time zone 'UTC')::date,0,0,count(*),0,0
        from arcade_private.v8_turn_results where finished_at>=cutoff group by 1
      union all
      select (created_at at time zone 'UTC')::date,0,0,0,count(*),0
        from arcade_private.v81_gift_audit where created_at>=cutoff group by 1
      union all
      select (created_at at time zone 'UTC')::date,0,0,0,0,sum(-change)
        from arcade_private.v8_wallet_entries where item is not null and created_at>=cutoff group by 1
    ), daily as (
      select start_date+n as day, coalesce(sum(r.profiles),0) as profiles, coalesce(sum(r.wallets),0) as wallets,
        coalesce(sum(r.matches),0) as matches, coalesce(sum(r.gifts),0) as gifts, coalesce(sum(r.spent),0) as spent
      from generate_series(0,days-1) n left join records r on r.day=start_date+n group by 1
    ), game_counts as (
      select game,count(*) as games, count(*) filter(where outcome=0) as draws
      from arcade_private.v8_turn_results
      where finished_at>=cutoff and finished_at<=now() group by game
    ), totals as (
      select sum(profiles) as profiles,sum(wallets) as wallets,sum(matches) as matches,
        sum(gifts) as gifts,sum(spent) as spent from daily
    )
    select jsonb_build_object(
      'daily',(select jsonb_agg(to_jsonb(d) order by d.day desc) from daily d),
      'totals',(select to_jsonb(t) from totals t),
      'games',coalesce((select jsonb_agg(to_jsonb(g) order by g.games desc,g.game) from game_counts g),'[]'),
      'open_reports',(select count(*) from arcade_private.v8_bug_reports where status not in ('closed','fixed'))
    )
  );
end;
$$;

revoke all on function public.arcade_v81_owner_analytics(integer) from public,anon,authenticated;
grant execute on function public.arcade_v81_owner_analytics(integer) to authenticated;

commit;
