-- 1. Une pause courte entre deux cours dans la même salle (15 min par défaut) n'est pas un créneau libre :
--    la salle reste occupée de la fin du premier cours au début du suivant.
-- 2. L'heure de départ d'une réservation est libre : on reste jusqu'au prochain cours (ou un autre groupe),
--    plus de plafond de 2 h. presence_max_duration_min couvre désormais toute une journée.

insert into public.app_config (key, value) values
  ('class_break_max_min', '15'),
  ('presence_max_duration_min', '720')
on conflict (key) do update set value = excluded.value;

-- Fin réelle d'occupation après un cours qui finit à p_end : si un autre cours de la salle (ou de sa famille)
-- commence dans la pause, la salle reste occupée jusqu'à son début. Les chaînes cours/pause/cours se suivent
-- naturellement, chaque cours prolongeant jusqu'au suivant.
create function public.class_busy_until(p_room text, p_end timestamptz) returns timestamptz
language sql stable set search_path = public as $$
  select coalesce((
    select min(n.starts_at) from classes n
    where n.room_id = any(room_family(p_room)) and not n.cancelled
      and n.starts_at >= p_end
      and n.starts_at <= p_end + make_interval(mins => cfg_int('class_break_max_min'))
  ), p_end)
$$;

-- Premier cours qui chevauche [p_from, p_to), pause comprise (start_presence, extend_presence)
create or replace function public.next_class_in(p_room text, p_from timestamptz, p_to timestamptz)
returns public.classes language sql stable set search_path = public as $$
  select c.* from public.classes c
  where c.room_id = any(public.room_family(p_room)) and not c.cancelled
    and tstzrange(c.starts_at, public.class_busy_until(p_room, c.ends_at)) && tstzrange(p_from, p_to)
  order by c.starts_at limit 1
$$;

create or replace function public.room_status(p_at timestamptz default now())
returns table (
  room_id text, building_id text, floor int, status text,
  class_module text, class_ends_at timestamptz,
  people int, dnd_until timestamptz,
  free_until timestamptz
)
language sql stable security invoker set search_path = public as $$
  select r.id, r.building_id, r.floor,
    case
      when cur.id is not null then 'class'
      when dnd.until is not null then 'dnd'
      when occ.n > 0 then 'occupied'
      when coalesce(op.people, 0) > 0 then 'shared'
      else 'free'
    end,
    cur.module, cur.ends_at,
    coalesce(op.people, 0) + coalesce(dnd.people, 0), dnd.until,
    nxt.starts_at
  from rooms r
  -- cours en cours, ou pendant une pause : le cours qui suit
  left join lateral (select c.id, c.module, c.ends_at from classes c
                     where c.room_id = any(room_family(r.id)) and not c.cancelled
                       and ((p_at >= c.starts_at and p_at < c.ends_at)
                            or (c.starts_at > p_at
                                and c.starts_at <= p_at + make_interval(mins => cfg_int('class_break_max_min'))
                                and exists (select 1 from classes m
                                            where m.room_id = any(room_family(r.id)) and not m.cancelled
                                              and m.ends_at <= p_at
                                              and m.ends_at >= c.starts_at - make_interval(mins => cfg_int('class_break_max_min')))))
                     order by c.starts_at limit 1) cur on true
  left join lateral (select max(lp.effective_end) as until, sum(lp.group_size)::int as people
                     from live_presences lp
                     where lp.room_id = r.id and lp.mode = 'dnd'
                       and p_at >= lp.starts_at and p_at < lp.effective_end) dnd on true
  left join lateral (select sum(lp.group_size)::int as people from live_presences lp
                     where lp.room_id = r.id and lp.mode = 'open'
                       and p_at >= lp.starts_at and p_at < lp.effective_end) op on true
  left join lateral (select count(*) as n from reports rp
                     where rp.room_id = r.id and rp.kind = 'occupied'
                       and p_at >= rp.created_at and p_at < rp.expires_at) occ on true
  left join lateral (select min(c.starts_at) as starts_at from classes c
                     where c.room_id = any(room_family(r.id)) and not c.cancelled and c.starts_at > p_at
                       and (c.starts_at at time zone 'Europe/Paris')::date
                           = (p_at at time zone 'Europe/Paris')::date) nxt on true
  where r.active
$$;

create or replace function public.free_rooms(p_from timestamptz, p_to timestamptz)
returns table (room_id text, building_id text, floor int, people int, free_until timestamptz)
language sql stable security invoker set search_path = public as $$
  select r.id, r.building_id, r.floor,
    coalesce((select sum(lp.group_size)::int from live_presences lp
              where lp.room_id = r.id and lp.mode = 'open'
                and tstzrange(lp.starts_at, lp.effective_end) && tstzrange(p_from, p_to)), 0),
    (select min(c.starts_at) from classes c
      where c.room_id = any(room_family(r.id)) and not c.cancelled and c.starts_at >= p_to
        and (c.starts_at at time zone 'Europe/Paris')::date = (p_to at time zone 'Europe/Paris')::date)
  from rooms r
  where r.active and r.bookable
    and not exists (select 1 from classes c where c.room_id = any(room_family(r.id)) and not c.cancelled
                    and tstzrange(c.starts_at, class_busy_until(r.id, c.ends_at)) && tstzrange(p_from, p_to))
    and not exists (select 1 from live_presences lp where lp.room_id = r.id and lp.mode = 'dnd'
                    and tstzrange(lp.starts_at, lp.effective_end) && tstzrange(p_from, p_to))
    and not exists (select 1 from reports rp where rp.room_id = r.id and rp.kind = 'occupied'
                    and tstzrange(rp.created_at, rp.expires_at) && tstzrange(p_from, p_to))
  order by r.building_id, r.floor, r.id
$$;

grant execute on function public.class_busy_until to authenticated;
