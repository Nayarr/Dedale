-- Notifications de changement de cours : chaque ingestion d'une semaine compare les séances avant / après
-- (même id Formadep) et note les changements à venir dans class_changes ; le scraper envoie ensuite une
-- notification push aux étudiants concernés (promo + groupe) puis marque le changement comme envoyé.

-- Abonnements Web Push (un par navigateur / appareil)
create table public.push_subscriptions (
  endpoint   text primary key,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);
create index push_subscriptions_user on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
create policy own_select on public.push_subscriptions for select to authenticated using (user_id = auth.uid());
create policy own_insert on public.push_subscriptions for insert to authenticated with check (user_id = auth.uid());
create policy own_update on public.push_subscriptions for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_delete on public.push_subscriptions for delete to authenticated using (user_id = auth.uid());
revoke all on public.push_subscriptions from anon;

-- Changements détectés, en attente d'envoi (notified_at null) ou envoyés
create table public.class_changes (
  id          bigint generated always as identity primary key,
  promo_id    int not null references public.promos (id) on delete cascade,
  kind        text not null check (kind in ('room', 'time', 'cancelled', 'removed', 'added')),
  module      text not null,
  starts_at   timestamptz not null,        -- horaire de la séance (le nouveau s'il a changé)
  old         jsonb,                       -- séance avant (null si ajoutée)
  new         jsonb,                       -- séance après (null si supprimée)
  detected_at timestamptz not null default now(),
  notified_at timestamptz
);
create index class_changes_pending on public.class_changes (detected_at) where notified_at is null;
alter table public.class_changes enable row level security;  -- aucune politique : service_role seulement
revoke all on public.class_changes from anon, authenticated;

-- Séances d'une promo sur une semaine, une entrée par séance Formadep (ses salles regroupées)
create function public.week_snapshot(p_promo_id int, p_week_start date)
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(formadep_id, s), '{}'::jsonb)
  from (
    select formadep_id, jsonb_build_object(
        'module', min(module),
        'starts_at', min(starts_at),
        'ends_at', min(ends_at),
        'cancelled', bool_or(cancelled),
        'rooms', jsonb_agg(distinct coalesce(room_id, nullif(room_raw, ''))) filter (where room_raw <> '')
      ) as s
    from classes
    where promo_id = p_promo_id
      and starts_at >= (p_week_start::timestamp at time zone 'Europe/Paris')
      and starts_at <  ((p_week_start + 7)::timestamp at time zone 'Europe/Paris')
    group by formadep_id
  ) x
$$;
revoke execute on function public.week_snapshot from public, anon, authenticated;

-- Changements entre deux instantanés d'une semaine. Rien si l'un des deux est vide : première récupération
-- de la semaine (pas de « nouveau cours » en rafale) ou page Formadep vide (pas d'annulations en rafale).
create function public.record_class_changes(p_promo_id int, p_old jsonb, p_new jsonb, p_now timestamptz default now())
returns int
language plpgsql security definer set search_path = public as $$
declare v_count int;
begin
  if p_old = '{}'::jsonb or p_new = '{}'::jsonb then
    return 0;
  end if;
  insert into class_changes (promo_id, kind, module, starts_at, old, new)
  select p_promo_id, k.kind, coalesce(n.value ->> 'module', o.value ->> 'module'),
         coalesce(n.value ->> 'starts_at', o.value ->> 'starts_at')::timestamptz, o.value, n.value
  from jsonb_each(p_old) o
  full join jsonb_each(p_new) n on n.key = o.key
  cross join lateral (
    select case
      when n.key is null then case when (o.value ->> 'cancelled')::boolean then null else 'removed' end
      when o.key is null then case when (n.value ->> 'cancelled')::boolean then null else 'added' end
      when not (o.value ->> 'cancelled')::boolean and (n.value ->> 'cancelled')::boolean then 'cancelled'
      when (n.value ->> 'cancelled')::boolean then null
      when (o.value ->> 'starts_at')::timestamptz <> (n.value ->> 'starts_at')::timestamptz
        or (o.value ->> 'ends_at')::timestamptz <> (n.value ->> 'ends_at')::timestamptz then 'time'
      when coalesce(o.value -> 'rooms', '[]') <> coalesce(n.value -> 'rooms', '[]') then 'room'
    end as kind
  ) k
  where k.kind is not null
    -- seulement les séances pas encore commencées (avant ou après le changement)
    and greatest(coalesce((o.value ->> 'starts_at')::timestamptz, '-infinity'),
                 coalesce((n.value ->> 'starts_at')::timestamptz, '-infinity')) > p_now;
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke execute on function public.record_class_changes from public, anon, authenticated;

-- ingest_week (version de 20261121000000_health.sql) + détection des changements
create or replace function public.ingest_week(p_promo_id int, p_week_start date, p_items jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_deleted int; v_inserted int; v_unmapped int; v_changes int; v_before jsonb;
begin
  v_before := week_snapshot(p_promo_id, p_week_start);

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

  v_changes := record_class_changes(p_promo_id, v_before, week_snapshot(p_promo_id, p_week_start));

  return jsonb_build_object('deleted', v_deleted, 'inserted', v_inserted, 'unmapped_rooms', v_unmapped,
                            'changes', v_changes);
end $$;
revoke execute on function public.ingest_week from public, anon, authenticated;
grant execute on function public.ingest_week to service_role;

-- Changements en attente d'envoi, avec les abonnements des étudiants de la promo (le groupe est filtré par
-- le scraper, qui sait lire les intitulés de séance). Changements de plus de 6 h : abandonnés (trop tard).
create function public.pending_push()
returns table (change_id bigint, promo_id int, kind text, module text, starts_at timestamptz, old jsonb, new jsonb,
               user_id uuid, group_td text, group_tp text, endpoint text, p256dh text, auth text)
language sql stable security definer set search_path = public as $$
  select c.id, c.promo_id, c.kind, c.module, c.starts_at, c.old, c.new,
         p.id, p.group_td, p.group_tp, s.endpoint, s.p256dh, s.auth
  from class_changes c
  join profiles p on p.promo_id = c.promo_id and p.group_td is not null
  join push_subscriptions s on s.user_id = p.id
  where c.notified_at is null and c.detected_at > now() - interval '6 hours'
  order by c.id
$$;
revoke execute on function public.pending_push from public, anon, authenticated;
