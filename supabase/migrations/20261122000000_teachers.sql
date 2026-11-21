-- Recherche de profs d'après les emplois du temps Formadep (colonne classes.teacher).
-- Ce n'est pas une localisation : on dit où un prof a cours, ou quand il est sans cours.

-- Un nom par ligne : « DECOBERT,FORTAS » donne deux profs. Les libellés qui ne sont pas des personnes
-- (« Autonomie FI2C », « ABSENCE », « ENS1 ») sont écartés.
create view public.class_teachers with (security_invoker = true) as
select c.id as class_id, upper(trim(t)) as teacher
from public.classes c
cross join lateral unnest(string_to_array(c.teacher, ',')) as t
where c.teacher is not null
  and char_length(trim(t)) >= 2
  and trim(t) !~* '^autonomie'
  and trim(t) !~* '^(absence|ens[0-9]*|tuteur|vacataire|[?]+)$';

-- Séances d'un prof sans doublons : une même séance peut être enregistrée pour plusieurs groupes.
create function public.teacher_classes(p_name text, p_from timestamptz, p_to timestamptz)
returns table (starts_at timestamptz, ends_at timestamptz, room_id text, room_label text,
               building_id text, floor int, module text, kind text, promos text[])
language sql stable security invoker set search_path = public as $$
  select c.starts_at, c.ends_at,
         max(c.room_id),
         -- salle brute (GEA non reconnue…) sauf « (Pas de salle) », « ! », « - »
         coalesce(max(c.room_id), nullif(regexp_replace(max(c.room_raw), '^\s*(\(.*\)|!+|-+)?\s*$', ''), '')),
         max(r.building_id), max(r.floor),
         min(c.module), min(c.kind),
         array_agg(distinct p.name order by p.name)
  from class_teachers ct
  join classes c on c.id = ct.class_id
  join promos p on p.id = c.promo_id
  left join rooms r on r.id = c.room_id
  where ct.teacher = upper(trim(p_name)) and not c.cancelled
    and c.starts_at < p_to and c.ends_at > p_from
  group by c.starts_at, c.ends_at, coalesce(c.room_id, c.room_raw)
  order by c.starts_at
$$;

-- État de profs à un instant : 'class' (en cours), 'free' (a cours aujourd'hui mais pas maintenant),
-- 'off' (pas de cours aujourd'hui). Recherche par nom (p_query) ou liste exacte (p_names, profs suivis).
create function public.teacher_status(p_query text default null, p_names text[] default null,
                                      p_at timestamptz default now())
returns table (
  name text, status text,
  room_id text, room_label text, building_id text, floor int, module text, ends_at timestamptz,
  last_room_label text, last_ends_at timestamptz,
  next_room_id text, next_room_label text, next_building_id text, next_module text, next_starts_at timestamptz,
  free_from timestamptz, free_until timestamptz,
  departments text[], week_classes int
)
language sql stable security invoker set search_path = public as $$
  with names as (
    select distinct ct.teacher
    from class_teachers ct
    join classes c on c.id = ct.class_id
    where c.starts_at > p_at - interval '60 days' and c.starts_at < p_at + interval '60 days'
      and (p_query is null or ct.teacher ilike '%' || trim(p_query) || '%')
      and (p_names is null or ct.teacher = any (select upper(trim(x)) from unnest(p_names) x))
      and (p_query is not null or p_names is not null)
  ),
  day as (
    select (p_at at time zone 'Europe/Paris')::date as d,
           date_trunc('week', p_at at time zone 'Europe/Paris') as week_start
  )
  select n.teacher,
    case when cur.starts_at is not null then 'class'
         when exists (select 1 from teacher_classes(n.teacher,
                        (select d from day)::timestamp at time zone 'Europe/Paris',
                        ((select d from day) + 1)::timestamp at time zone 'Europe/Paris')) then 'free'
         else 'off' end,
    cur.room_id, cur.room_label, cur.building_id, cur.floor, cur.module, cur.ends_at,
    lst.room_label, lst.ends_at,
    nxt.room_id, nxt.room_label, nxt.building_id, nxt.module, nxt.starts_at,
    coalesce(cur.ends_at, p_at),
    case when (nxt.starts_at at time zone 'Europe/Paris')::date = (select d from day) then nxt.starts_at end,
    (select array_agg(distinct dp.name order by dp.name)
       from class_teachers ct join classes c on c.id = ct.class_id
       join promos p on p.id = c.promo_id join departments dp on dp.id = p.department_id
      where ct.teacher = n.teacher and c.starts_at > p_at - interval '30 days' and c.starts_at < p_at + interval '30 days'),
    (select count(*)::int from teacher_classes(n.teacher,
        (select week_start from day) at time zone 'Europe/Paris',
        ((select week_start from day) + interval '7 days') at time zone 'Europe/Paris'))
  from names n
  left join lateral (select * from teacher_classes(n.teacher, p_at, p_at + interval '1 second')
                     where starts_at <= p_at order by ends_at desc limit 1) cur on true
  left join lateral (select * from teacher_classes(n.teacher,
                        (select d from day)::timestamp at time zone 'Europe/Paris', p_at)
                     where ends_at <= p_at order by ends_at desc limit 1) lst on true
  left join lateral (select * from teacher_classes(n.teacher, coalesce(cur.ends_at, p_at), p_at + interval '21 days')
                     where starts_at >= coalesce(cur.ends_at, p_at) order by starts_at limit 1) nxt on true
  order by (n.teacher ilike coalesce(trim(p_query), '') || '%') desc, n.teacher
  limit 30
$$;

revoke execute on function public.teacher_classes, public.teacher_status from public, anon;
grant execute on function public.teacher_classes, public.teacher_status to authenticated;
