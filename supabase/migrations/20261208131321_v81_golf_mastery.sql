begin;

alter table arcade_private.v81_mastery_stats drop constraint v81_mastery_stats_game_check;
alter table arcade_private.v81_mastery_stats add constraint v81_mastery_stats_game_check check (game in ('shootout','moto','golf'));

create table arcade_private.v81_golf_mastery_days (
  player uuid not null references public.arcade_profiles(id) on delete cascade,
  day date not null,
  xp integer not null check (xp in (30,40,50)),
  primary key(player,day)
);
alter table arcade_private.v81_golf_mastery_days enable row level security;
revoke all on arcade_private.v81_golf_mastery_days from public,anon,authenticated;

create function arcade_private.v81_record_golf_mastery()
returns trigger language plpgsql set search_path='' as $$
declare day_utc date := (now() at time zone 'UTC')::date;
begin
  with totals as (
    select p.player,sum(c.strokes) as strokes from arcade_private.v81_golf_players p
    join arcade_private.v81_golf_cards c on c.room=p.room and c.player=p.player
    where p.room=new.id and p.joined group by p.player having count(*)=new.holes
  ), leaderboard as (
    select player,rank() over (order by strokes) as place,count(*) over (partition by strokes) as tied from totals
  ), credits as (
    insert into arcade_private.v81_golf_mastery_days(player,day,xp)
    select player,day_utc,case when place>1 then 30 when tied>1 then 40 else 50 end
    from leaderboard order by player on conflict do nothing returning player,xp
  )
  insert into arcade_private.v81_mastery_stats as stats(player,game,played,wins,draws,xp)
  select l.player,'golf',1,(l.place=1 and l.tied=1)::integer,(l.place=1 and l.tied>1)::integer,coalesce(c.xp,0)
    from leaderboard l left join credits c on c.player=l.player order by l.player
  on conflict(player,game) do update set played=stats.played+1,wins=stats.wins+excluded.wins,
    draws=stats.draws+excluded.draws,xp=stats.xp+excluded.xp;
  return new;
end;
$$;
revoke all on function arcade_private.v81_record_golf_mastery() from public,anon,authenticated;

create trigger v81_record_golf_mastery after update of phase on arcade_private.v81_golf_rooms
for each row when (old.phase='play' and new.phase='finished' and new.verified)
execute function arcade_private.v81_record_golf_mastery();

create or replace function public.arcade_v81_mastery()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare who uuid := auth.uid();
begin
  perform arcade_private.require_username();
  return (
    select jsonb_agg(jsonb_build_object('id',g.id,'xp',coalesce(s.xp,0),'played',coalesce(s.played,0),
      'wins',coalesce(s.wins,0),'draws',coalesce(s.draws,0)) order by g.position)
    from (values ('moto',1),('shootout',2),('golf',3)) g(id,position)
    left join arcade_private.v81_mastery_stats s on s.game=g.id and s.player=who
  );
end;
$$;

commit;
