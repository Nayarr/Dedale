-- Rapport de santé des données (lu par le script de health check, clé service_role uniquement)
create function public.health_report(p_at timestamptz default now())
returns jsonb
language sql stable security definer set search_path = public as $$
  with
  week as (
    select (date_trunc('week', p_at at time zone 'Europe/Paris'))::date as monday
  ),
  bounds as (
    select (monday::timestamp at time zone 'Europe/Paris')        as this_start,
           ((monday + 7)::timestamp at time zone 'Europe/Paris')  as next_start,
           ((monday + 14)::timestamp at time zone 'Europe/Paris') as next_end
    from week
  ),
  last_run as (
    select * from scrape_runs order by started_at desc limit 1
  ),
  last_ok as (
    select max(finished_at) as at from scrape_runs where status = 'ok'
  ),
  per_dep as (
    select d.id, d.name,
      count(c.id) filter (where c.starts_at >= b.this_start and c.starts_at < b.next_start) as this_week,
      count(c.id) filter (where c.starts_at >= b.next_start and c.starts_at < b.next_end)   as next_week
    from departments d
    cross join bounds b
    left join promos p on p.department_id = d.id
    left join classes c on c.promo_id = p.id
    where d.scrape
    group by d.id, d.name
  ),
  mapping as (
    select count(*) filter (where c.room_raw <> '')                         as with_room,
           count(*) filter (where c.room_raw <> '' and c.room_id is not null) as mapped
    from classes c, bounds b
    where c.starts_at >= b.this_start and c.starts_at < b.next_end
  )
  select jsonb_build_object(
    'at', p_at,
    'rooms', jsonb_build_object(
      'total', (select count(*) from rooms where active),
      'bookable', (select count(*) from rooms where active and bookable)),
    'last_scrape', (select jsonb_build_object(
      'status', status, 'started_at', started_at, 'finished_at', finished_at,
      'error', error, 'classes', stats -> 'classes') from last_run),
    'last_ok_scrape_age_hours',
      (select round((extract(epoch from p_at - at) / 3600)::numeric, 1) from last_ok),
    'classes_by_department', coalesce((select jsonb_agg(jsonb_build_object(
      'department', id, 'name', name, 'this_week', this_week, 'next_week', next_week) order by id) from per_dep), '[]'),
    'room_mapping', (select jsonb_build_object(
      'with_room', with_room, 'mapped', mapped,
      'ratio', case when with_room = 0 then null else round(mapped::numeric / with_room, 3) end) from mapping),
    'unknown_rooms_last_7_days', (select coalesce(jsonb_agg(room_raw order by seen_count desc), '[]')
      from unknown_rooms where last_seen > p_at - interval '7 days'),
    'live_presences', (select count(*) from live_presences),
    'announcements', (select count(*) from announcements
      where starts_at <= p_at and (ends_at is null or ends_at > p_at))
  )
$$;

revoke execute on function public.health_report from public, anon, authenticated;
grant execute on function public.health_report to service_role;

-- Salles inconnues : on ne journalise que les noms que le scraper reconnaît comme des salles
-- (room_code renseigné) mais absents du catalogue, pas « DISTANCIEL », « Evaluation »…
create or replace function public.ingest_week(p_promo_id int, p_week_start date, p_items jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_deleted int; v_inserted int; v_unmapped int;
begin
  delete from classes
  where promo_id = p_promo_id
    and starts_at >= (p_week_start::timestamp at time zone 'Europe/Paris')
    and starts_at <  ((p_week_start + 7)::timestamp at time zone 'Europe/Paris');
  get diagnostics v_deleted = row_count;

  insert into classes (formadep_id, promo_id, room_raw, room_id, starts_at, ends_at,
                       module, teacher, kind, cancelled, raw)
  select (i->>'formadep_id')::bigint, p_promo_id, coalesce(i->>'room_raw', ''),
         coalesce(r.id, a.room_id),
         ((i->>'date')::date + (i->>'start')::time) at time zone 'Europe/Paris',
         ((i->>'date')::date + (i->>'end')::time) at time zone 'Europe/Paris',
         i->>'module', i->>'teacher', i->>'kind', coalesce((i->>'cancelled')::boolean, false), i->>'raw'
  from jsonb_array_elements(p_items) i
  left join rooms r on r.id = i->>'room_code'
  left join room_aliases a on a.alias = i->>'room_raw'
  on conflict (promo_id, formadep_id, room_raw) do nothing;
  get diagnostics v_inserted = row_count;

  insert into unknown_rooms as u (room_raw)
  select distinct i->>'room_code'
  from jsonb_array_elements(p_items) i
  where nullif(i->>'room_code', '') is not null
    and not exists (select 1 from rooms r where r.id = i->>'room_code')
    and not exists (select 1 from room_aliases a where a.alias = i->>'room_raw')
  on conflict (room_raw) do update set seen_count = u.seen_count + 1, last_seen = now();
  get diagnostics v_unmapped = row_count;

  return jsonb_build_object('deleted', v_deleted, 'inserted', v_inserted, 'unmapped_rooms', v_unmapped);
end $$;

revoke execute on function public.ingest_week from public, anon, authenticated;
grant execute on function public.ingest_week to service_role;

-- on repart d'une liste propre
delete from public.unknown_rooms;
