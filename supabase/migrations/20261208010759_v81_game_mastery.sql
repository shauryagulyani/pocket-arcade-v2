begin;
create table if not exists arcade_private.v81_mastery_stats (
  player uuid references public.arcade_profiles(id) on delete cascade,
  game text check (game in ('shootout','moto')),
  played integer not null default 0,
  wins integer not null default 0,
  draws integer not null default 0,
  xp bigint not null default 0,
  primary key(player,game)
);
create table if not exists arcade_private.v81_mastery_credit (
  player uuid references public.arcade_profiles(id) on delete cascade,
  game text check (game in ('shootout','moto')),
  day date,
  rival uuid references public.arcade_profiles(id) on delete cascade,
  xp integer not null check (xp in (30,40,50)),
  primary key(player,game,day,rival)
);
create index if not exists v81_mastery_credit_rival on arcade_private.v81_mastery_credit(rival);
alter table arcade_private.v81_mastery_stats enable row level security;
alter table arcade_private.v81_mastery_credit enable row level security;
revoke all on arcade_private.v81_mastery_stats,arcade_private.v81_mastery_credit from public,anon,authenticated;

create or replace function arcade_private.v81_record_mastery()
returns trigger language plpgsql set search_path = '' as $$
declare day_utc date := (new.finished_at at time zone 'UTC')::date;
begin
  insert into arcade_private.v81_mastery_stats as stats(player,game,played,wins,draws)
    select participant.player,new.game,1,(participant.outcome=1)::integer,(participant.outcome=0)::integer
    from (values (new.host,new.outcome),(new.guest,-new.outcome)) participant(player,outcome)
    order by participant.player
    on conflict(player,game) do update set played=stats.played+1,wins=stats.wins+excluded.wins,draws=stats.draws+excluded.draws;

  with credited as (insert into arcade_private.v81_mastery_credit(player,game,day,rival,xp)
    select participant.player,new.game,day_utc,participant.rival,40+participant.outcome*10
    from (values (new.host,new.guest,new.outcome),(new.guest,new.host,-new.outcome)) participant(player,rival,outcome)
    where (select count(*) from arcade_private.v81_mastery_credit c where c.player=participant.player
      and c.game=new.game and c.day=day_utc)<3
    order by participant.player
    on conflict do nothing returning player,game,xp)
  update arcade_private.v81_mastery_stats s set xp=s.xp+c.xp
    from credited c where s.player=c.player and s.game=c.game;
  return new;
end;
$$;
drop trigger if exists v81_record_mastery on arcade_private.v8_turn_results;
create trigger v81_record_mastery after insert on arcade_private.v8_turn_results
for each row execute function arcade_private.v81_record_mastery();

create or replace function public.arcade_v81_mastery()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare who uuid := auth.uid();
begin
  perform arcade_private.require_username();
  return (
    select jsonb_agg(jsonb_build_object('id',g.id,'xp',coalesce(s.xp,0),'played',coalesce(s.played,0),
      'wins',coalesce(s.wins,0),'draws',coalesce(s.draws,0)) order by g.id)
    from (values ('shootout'),('moto')) g(id)
    left join arcade_private.v81_mastery_stats s on s.game=g.id and s.player=who
  );
end;
$$;

revoke all on function arcade_private.v81_record_mastery(),public.arcade_v81_mastery() from public,anon,authenticated;
grant execute on function public.arcade_v81_mastery() to authenticated;
commit;
