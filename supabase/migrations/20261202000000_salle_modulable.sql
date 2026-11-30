-- Salles à cloison mobile : la 006 et la 006 bis (RT) sont séparées par un mur dépliable.
--
-- - Pour réserver, c'est une seule salle : « 006 / 006 bis » (RT-006-006BIS), la seule réservable.
-- - Pour retrouver un prof, on garde la salle exacte de Formadep : 006, 006 bis, ou les deux
--   (« RT-006_006BIS »). teacher_classes / teacher_status lisent classes.room_id tel quel.
-- - Un cours dans n'importe laquelle des trois occupe la salle réservable (et inversement,
--   un cours dans la salle entière occupe la 006 et la 006 bis).

alter table public.rooms add column part_of text references public.rooms(id);
comment on column public.rooms.part_of is
  'Partie d''une salle modulable : la réservation se fait sur la salle indiquée ici';

-- La salle, la salle entière dont elle fait partie, et ses parties
create function public.room_family(p_room text) returns text[]
language sql stable set search_path = public as $$
  select coalesce(array_agg(r.id), array[p_room]) from rooms r
  where r.id = p_room or r.part_of = p_room
     or r.id = (select part_of from rooms where id = p_room)
$$;

-- Données : la salle entière, ses deux parties, l'alias Formadep.
-- Sur une base neuve, les salles n'existent pas encore (c'est seed.sql qui les crée, après les migrations).
insert into public.rooms (id, building_id, floor, label, kind, bookable)
select 'RT-006-006BIS', 'RT', 0, '006 / 006 bis', null, true
where exists (select 1 from public.buildings where id = 'RT')
on conflict (id) do nothing;
update public.rooms set part_of = 'RT-006-006BIS', bookable = false where id in ('RT-006', 'RT-006BIS');
insert into public.room_aliases (alias, room_id)
select 'RT-006_006BIS', 'RT-006-006BIS'
where exists (select 1 from public.rooms where id = 'RT-006-006BIS')
on conflict (alias) do update set room_id = excluded.room_id;
-- les cours « 006 + 006 bis » déjà importés étaient rattachés à la 006 seule
update public.classes set room_id = 'RT-006-006BIS'
 where room_id = 'RT-006' and upper(room_raw) ~ '^RT-006[^0-9]+006';
-- les réservations en cours ou à venir sur une des parties passent sur la salle entière
update public.presences set room_id = 'RT-006-006BIS'
 where room_id in ('RT-006', 'RT-006BIS') and ended_at is null and ends_at > now();
update public.reports set room_id = 'RT-006-006BIS'
 where room_id in ('RT-006', 'RT-006BIS') and expires_at > now();

-- Premier cours qui chevauche [p_from, p_to) dans la salle ou une salle de sa famille.
-- Sert à start_presence et extend_presence.
create or replace function public.next_class_in(p_room text, p_from timestamptz, p_to timestamptz)
returns public.classes language sql stable set search_path = public as $$
  select c.* from public.classes c
  where c.room_id = any(public.room_family(p_room)) and not c.cancelled
    and tstzrange(c.starts_at, c.ends_at) && tstzrange(p_from, p_to)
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
  left join lateral (select c.id, c.module, c.ends_at from classes c
                     where c.room_id = any(room_family(r.id)) and not c.cancelled
                       and p_at >= c.starts_at and p_at < c.ends_at
                     order by c.ends_at desc limit 1) cur on true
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
                    and tstzrange(c.starts_at, c.ends_at) && tstzrange(p_from, p_to))
    and not exists (select 1 from live_presences lp where lp.room_id = r.id and lp.mode = 'dnd'
                    and tstzrange(lp.starts_at, lp.effective_end) && tstzrange(p_from, p_to))
    and not exists (select 1 from reports rp where rp.room_id = r.id and rp.kind = 'occupied'
                    and tstzrange(rp.created_at, rp.expires_at) && tstzrange(p_from, p_to))
  order by r.building_id, r.floor, r.id
$$;

-- Un cours publié en 006 (ou 006 bis) reprend aussi la main sur les réservations de la salle entière
create or replace function public.classes_take_over_presences() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.cancelled or new.room_id is null then return null; end if;
  update presences set ended_at = now(), end_reason = 'cancelled'
   where room_id = any(room_family(new.room_id)) and ended_at is null and starts_at > now()
     and starts_at >= new.starts_at and starts_at < new.ends_at;
  update presences set ends_at = new.starts_at
   where room_id = any(room_family(new.room_id)) and ended_at is null
     and starts_at < new.starts_at and ends_at > new.starts_at;
  return null;
end $$;

grant execute on function public.room_family to authenticated;
