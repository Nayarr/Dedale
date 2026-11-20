-- SallesResa : schéma initial
-- Salles de l'IUT Créteil-Vitry (site de Vitry), emplois du temps issus de Formadep360,
-- présences « j'y vais » (mode ouvert / ne pas déranger) et signalements.

create extension if not exists btree_gist;

-- ---------------------------------------------------------------------------
-- Configuration
-- ---------------------------------------------------------------------------
create table public.app_config (
  key   text primary key,
  value jsonb not null
);

insert into public.app_config (key, value) values
  ('allowed_email_domains', '["u-pec.fr", "etu.u-pec.fr"]'),
  ('presence_max_advance_min', '60'),     -- on annonce une présence au plus tôt 1h avant
  ('presence_checkin_grace_min', '15'),   -- validation « on y est » dans les 15 min après le début
  ('presence_max_duration_min', '120'),   -- 2h max, prolongeable sur place
  ('occupied_report_ttl_min', '60'),      -- un signalement « occupée » expire au bout d'1h
  ('dnd_contest_ban_threshold', '3'),     -- 3 présences contestées en 30 jours…
  ('dnd_contest_ban_days', '7');          -- … = mode « ne pas déranger » bloqué 7 jours

create function public.cfg_int(p_key text) returns int
language sql stable as $$ select (value #>> '{}')::int from public.app_config where key = p_key $$;

-- ---------------------------------------------------------------------------
-- Référentiel : bâtiments, salles
-- ---------------------------------------------------------------------------
create table public.buildings (
  id        text primary key,               -- 'INFO', 'RT', 'CHIMIE', 'GEA'
  name      text not null,
  map_shape jsonb                            -- contour sur le plan (à remplir avec les vrais plans)
);

create table public.rooms (
  id          text primary key,              -- code normalisé Formadep : 'INFO-017', 'RT-109', 'CH035'…
  building_id text not null references public.buildings(id),
  floor       int,                           -- 0 = rez-de-chaussée
  label       text,                          -- nom affiché si différent du code
  kind        text,                          -- 'td', 'tp', 'info', 'amphi'…
  capacity    int,
  bookable    boolean not null default true, -- false = salle de TP spécialisée, labo…
  active      boolean not null default true,
  map_shape   jsonb                          -- polygone sur le plan d'étage (plus tard)
);

-- Variantes de noms vues dans Formadep ('INFO-017.', 'RT-107_', 'RT-006_006BIS'…) -> salle
create table public.room_aliases (
  alias   text primary key,
  room_id text not null references public.rooms(id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- Emplois du temps (alimentés par le scraper, clé service_role uniquement)
-- ---------------------------------------------------------------------------
create table public.departments (
  id     int primary key,                    -- paramètre dep= de Formadep
  name   text not null,
  scrape boolean not null default true
);

create table public.promos (
  id            int primary key,             -- paramètre promo= de Formadep
  department_id int not null references public.departments(id),
  name          text not null,
  updated_at    timestamptz not null default now()
);

create table public.classes (
  id           bigint generated always as identity primary key,
  formadep_id  bigint not null,              -- id de séance Formadep (LayerNNN)
  promo_id     int not null references public.promos(id) on delete cascade,
  room_raw     text not null default '',     -- nom de salle tel que dans Formadep ('' = aucune)
  room_id      text references public.rooms(id) on delete set null,
  starts_at    timestamptz not null,
  ends_at      timestamptz not null,
  module       text not null,
  teacher      text,
  kind         text,                         -- 'TD - 5', 'TP', 'Cours'…
  cancelled    boolean not null default false,
  raw          text,
  scraped_at   timestamptz not null default now(),
  unique (promo_id, formadep_id, room_raw),
  check (ends_at > starts_at)
);
create index classes_room_time on public.classes using gist (room_id, tstzrange(starts_at, ends_at));
create index classes_starts on public.classes (starts_at);

create table public.unknown_rooms (               -- noms de salles Formadep non reconnus, à trier
  room_raw   text primary key,
  seen_count int not null default 1,
  last_seen  timestamptz not null default now()
);

create table public.scrape_runs (
  id          bigint generated always as identity primary key,
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  status      text not null default 'running' check (status in ('running', 'ok', 'error')),
  stats       jsonb,
  error       text
);

create table public.announcements (               -- bannière « blocus », « période d'examens »…
  id         bigint generated always as identity primary key,
  message    text not null,
  level      text not null default 'warning' check (level in ('info', 'warning')),
  starts_at  timestamptz not null default now(),
  ends_at    timestamptz
);

-- ---------------------------------------------------------------------------
-- Utilisateurs, présences, signalements
-- ---------------------------------------------------------------------------
create table public.profiles (
  id              uuid primary key references auth.users(id) on delete cascade,
  display_name    text not null check (char_length(display_name) between 2 and 32),
  dnd_banned_until timestamptz,
  created_at      timestamptz not null default now()
);

create table public.presences (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles(id) on delete cascade,
  room_id       text not null references public.rooms(id),
  mode          text not null check (mode in ('open', 'dnd')),
  group_size    int not null default 1 check (group_size between 1 and 50),
  note          text check (char_length(note) <= 140),
  starts_at     timestamptz not null,
  ends_at       timestamptz not null,
  checked_in_at timestamptz,
  ended_at      timestamptz,                  -- fin anticipée (départ, contestation, annulation)
  end_reason    text check (end_reason in ('left', 'cancelled', 'contested', 'no_checkin')),
  created_at    timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index presences_room_time on public.presences using gist (room_id, tstzrange(starts_at, ends_at));
create index presences_user on public.presences (user_id, ends_at);

create table public.reports (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  room_id     text not null references public.rooms(id),
  kind        text not null check (kind in ('occupied', 'empty')),
  presence_id uuid references public.presences(id) on delete set null,  -- présence contestée
  note        text check (char_length(note) <= 140),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);
create index reports_room on public.reports (room_id, expires_at);

-- ---------------------------------------------------------------------------
-- Fin effective d'une présence (heure prévue, départ anticipé, ou absence de validation)
-- ---------------------------------------------------------------------------
create function public.presence_effective_end(p public.presences) returns timestamptz
language sql stable as $$
  select least(
    p.ends_at,
    coalesce(p.ended_at, 'infinity'),
    case when p.checked_in_at is null
         then p.starts_at + make_interval(mins => public.cfg_int('presence_checkin_grace_min'))
         else 'infinity' end
  )
$$;

-- Présences encore valables (en cours ou à venir)
create view public.live_presences with (security_invoker = true) as
select p.*, pr.display_name, public.presence_effective_end(p) as effective_end
from public.presences p
join public.profiles pr on pr.id = p.user_id
where public.presence_effective_end(p) > now();

-- ---------------------------------------------------------------------------
-- RLS : lecture pour les connectés, écritures uniquement via les fonctions ci-dessous
-- ---------------------------------------------------------------------------
alter table public.app_config     enable row level security;
alter table public.buildings      enable row level security;
alter table public.rooms          enable row level security;
alter table public.room_aliases   enable row level security;
alter table public.departments    enable row level security;
alter table public.promos         enable row level security;
alter table public.classes        enable row level security;
alter table public.unknown_rooms  enable row level security;
alter table public.scrape_runs    enable row level security;
alter table public.announcements  enable row level security;
alter table public.profiles       enable row level security;
alter table public.presences      enable row level security;
alter table public.reports        enable row level security;

create policy read_all on public.app_config    for select to authenticated using (true);
create policy read_all on public.buildings     for select to authenticated using (true);
create policy read_all on public.rooms         for select to authenticated using (true);
create policy read_all on public.departments   for select to authenticated using (true);
create policy read_all on public.promos        for select to authenticated using (true);
create policy read_all on public.classes       for select to authenticated using (true);
create policy read_all on public.announcements for select to authenticated using (true);
create policy read_all on public.profiles      for select to authenticated using (true);
create policy read_all on public.presences     for select to authenticated using (true);
create policy read_all on public.reports       for select to authenticated using (true);
create policy update_own on public.profiles    for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
-- Seule la colonne display_name est modifiable par l'utilisateur
revoke update on public.profiles from authenticated;
grant update (display_name) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- Comptes : adresse universitaire obligatoire + création du profil
-- ---------------------------------------------------------------------------
create function public.hook_before_user_created(event jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_email  text := lower(event #>> '{user,email}');
  v_domain text := split_part(v_email, '@', 2);
begin
  if v_email is null or v_domain = '' or not exists (
    select 1 from jsonb_array_elements_text(
      (select value from public.app_config where key = 'allowed_email_domains')) d
    where d = v_domain
  ) then
    return jsonb_build_object('error', jsonb_build_object(
      'http_code', 403,
      'message', 'Utilise ton adresse e-mail universitaire (UPEC).'));
  end if;
  return '{}'::jsonb;
end $$;

grant execute on function public.hook_before_user_created to supabase_auth_admin;
revoke execute on function public.hook_before_user_created from authenticated, anon, public;
grant select on public.app_config to supabase_auth_admin;
create policy auth_admin_read on public.app_config for select to supabase_auth_admin using (true);

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(nullif(split_part(new.email, '@', 1), ''), 'etudiant'), 32));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Fonctions métier
-- ---------------------------------------------------------------------------

-- Premier cours (non annulé) qui chevauche [p_from, p_to) dans la salle
create function public.next_class_in(p_room text, p_from timestamptz, p_to timestamptz)
returns public.classes language sql stable as $$
  select c.* from public.classes c
  where c.room_id = p_room and not c.cancelled
    and tstzrange(c.starts_at, c.ends_at) && tstzrange(p_from, p_to)
  order by c.starts_at limit 1
$$;

-- Annoncer une présence. Retourne la présence créée (ends_at éventuellement raccourci par un cours).
create function public.start_presence(
  p_room_id    text,
  p_mode       text,
  p_ends_at    timestamptz,
  p_starts_at  timestamptz default null,
  p_group_size int default 1,
  p_note       text default null
) returns public.presences
language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_start timestamptz := greatest(coalesce(p_starts_at, now()), now());
  v_end   timestamptz := p_ends_at;
  v_class public.classes;
  v_row   public.presences;
begin
  if v_uid is null then raise exception 'Non connecté' using errcode = '28000'; end if;
  if p_mode not in ('open', 'dnd') then raise exception 'Mode inconnu : %', p_mode; end if;
  if not exists (select 1 from rooms where id = p_room_id and active and bookable) then
    raise exception 'Salle indisponible dans l''application';
  end if;
  if v_start > now() + make_interval(mins => cfg_int('presence_max_advance_min')) then
    raise exception 'Une présence s''annonce au plus tôt % min à l''avance', cfg_int('presence_max_advance_min');
  end if;
  if v_end <= v_start then raise exception 'L''heure de fin doit être après l''heure de début'; end if;
  if v_end > v_start + make_interval(mins => cfg_int('presence_max_duration_min')) then
    raise exception 'Durée maximale : % min (prolongeable sur place)', cfg_int('presence_max_duration_min');
  end if;

  -- sérialise les écritures sur cette salle et sur cet utilisateur
  perform pg_advisory_xact_lock(hashtext('room:' || p_room_id));
  perform pg_advisory_xact_lock(hashtext('user:' || v_uid::text));

  if exists (select 1 from live_presences where user_id = v_uid) then
    raise exception 'Tu as déjà une présence en cours ou à venir';
  end if;

  -- le cours reprend toujours la main
  v_class := next_class_in(p_room_id, v_start, v_end);
  if v_class.id is not null then
    if v_class.starts_at <= v_start then
      raise exception 'Cours en cours dans cette salle jusqu''à %',
        to_char(v_class.ends_at at time zone 'Europe/Paris', 'HH24:MI');
    end if;
    v_end := v_class.starts_at;
  end if;

  if p_mode = 'dnd' then
    if exists (select 1 from profiles where id = v_uid and dnd_banned_until > now()) then
      raise exception 'Mode « ne pas déranger » temporairement bloqué pour ton compte';
    end if;
    if exists (select 1 from live_presences lp where lp.room_id = p_room_id
               and tstzrange(lp.starts_at, lp.effective_end) && tstzrange(v_start, v_end)) then
      raise exception 'Il y a déjà du monde prévu dans cette salle : mode « ne pas déranger » impossible';
    end if;
    if exists (select 1 from reports r where r.room_id = p_room_id and r.kind = 'occupied' and r.expires_at > now()) then
      raise exception 'Salle signalée occupée';
    end if;
  else
    if exists (select 1 from live_presences lp where lp.room_id = p_room_id and lp.mode = 'dnd'
               and tstzrange(lp.starts_at, lp.effective_end) && tstzrange(v_start, v_end)) then
      raise exception 'Un groupe a demandé à ne pas être dérangé dans cette salle sur ce créneau';
    end if;
  end if;

  insert into presences (user_id, room_id, mode, group_size, note, starts_at, ends_at,
                         checked_in_at)
  values (v_uid, p_room_id, p_mode, p_group_size, nullif(trim(p_note), ''), v_start, v_end,
          case when p_starts_at is null or p_starts_at <= now() then now() end)  -- « on y est » direct
  returning * into v_row;
  return v_row;
end $$;

-- « On y est » : valider sa présence sur place
create function public.check_in(p_presence_id uuid) returns public.presences
language plpgsql security definer set search_path = public as $$
declare v_row public.presences;
begin
  select * into v_row from presences where id = p_presence_id and user_id = auth.uid() for update;
  if not found then raise exception 'Présence introuvable'; end if;
  if presence_effective_end(v_row) <= now() then raise exception 'Cette présence est terminée'; end if;
  if v_row.checked_in_at is not null then return v_row; end if;
  if now() < v_row.starts_at - interval '10 minutes' then
    raise exception 'Trop tôt pour valider : début à %', to_char(v_row.starts_at at time zone 'Europe/Paris', 'HH24:MI');
  end if;
  update presences set checked_in_at = now() where id = v_row.id returning * into v_row;
  return v_row;
end $$;

-- « On part » : libérer la salle avant l'heure prévue (ou annuler une présence à venir)
create function public.leave_presence(p_presence_id uuid) returns public.presences
language plpgsql security definer set search_path = public as $$
declare v_row public.presences;
begin
  select * into v_row from presences where id = p_presence_id and user_id = auth.uid() for update;
  if not found then raise exception 'Présence introuvable'; end if;
  if presence_effective_end(v_row) <= now() then return v_row; end if;
  update presences
     set ended_at = now(),
         end_reason = case when now() < starts_at then 'cancelled' else 'left' end
   where id = v_row.id returning * into v_row;
  return v_row;
end $$;

-- Prolonger sur place (nouvelle fin limitée à now() + durée max, et coupée par un cours)
create function public.extend_presence(p_presence_id uuid, p_ends_at timestamptz) returns public.presences
language plpgsql security definer set search_path = public as $$
declare v_row public.presences; v_end timestamptz := p_ends_at; v_class public.classes;
begin
  select * into v_row from presences where id = p_presence_id and user_id = auth.uid() for update;
  if not found then raise exception 'Présence introuvable'; end if;
  if presence_effective_end(v_row) <= now() then raise exception 'Cette présence est terminée'; end if;
  if v_row.checked_in_at is null then raise exception 'Valide d''abord ta présence sur place'; end if;
  if v_end <= v_row.ends_at then raise exception 'La nouvelle heure doit être après %',
    to_char(v_row.ends_at at time zone 'Europe/Paris', 'HH24:MI'); end if;
  if v_end > now() + make_interval(mins => cfg_int('presence_max_duration_min')) then
    raise exception 'Prolongation limitée à % min à partir de maintenant', cfg_int('presence_max_duration_min');
  end if;
  perform pg_advisory_xact_lock(hashtext('room:' || v_row.room_id));
  v_class := next_class_in(v_row.room_id, v_row.ends_at, v_end);
  if v_class.id is not null then v_end := v_class.starts_at; end if;
  if v_row.mode = 'dnd' and exists (
      select 1 from live_presences lp where lp.room_id = v_row.room_id and lp.id <> v_row.id
      and tstzrange(lp.starts_at, lp.effective_end) && tstzrange(v_row.ends_at, v_end)) then
    raise exception 'Un autre groupe est prévu dans la salle après toi';
  end if;
  if v_end <= v_row.ends_at then raise exception 'Un cours commence à la fin de ta présence'; end if;
  update presences set ends_at = v_end where id = v_row.id returning * into v_row;
  return v_row;
end $$;

-- Signalement : 'occupied' (des gens sans l'appli) ou 'empty' (personne alors qu'une présence est annoncée).
-- Un seul signalement 'empty' suffit à annuler les présences « ne pas déranger » en cours dans la salle.
create function public.report_room(p_room_id text, p_kind text, p_note text default null)
returns public.reports
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_row public.reports;
  v_p   record;
  v_contested uuid;
begin
  if v_uid is null then raise exception 'Non connecté' using errcode = '28000'; end if;
  if p_kind not in ('occupied', 'empty') then raise exception 'Type de signalement inconnu'; end if;
  if not exists (select 1 from rooms where id = p_room_id) then raise exception 'Salle inconnue'; end if;
  perform pg_advisory_xact_lock(hashtext('room:' || p_room_id));

  if p_kind = 'empty' then
    -- annule les présences « ne pas déranger » en cours (pas celles à venir) des autres utilisateurs
    for v_p in
      select id, user_id from live_presences
      where room_id = p_room_id and mode = 'dnd' and starts_at <= now() and user_id <> v_uid
    loop
      update presences set ended_at = now(), end_reason = 'contested' where id = v_p.id;
      v_contested := v_p.id;
      -- abus répétés : blocage temporaire du mode « ne pas déranger »
      if (select count(*) from presences where user_id = v_p.user_id and end_reason = 'contested'
          and ended_at > now() - interval '30 days') >= cfg_int('dnd_contest_ban_threshold') then
        update profiles set dnd_banned_until = now() + make_interval(days => cfg_int('dnd_contest_ban_days'))
        where id = v_p.user_id;
      end if;
    end loop;
    -- la salle est vide : les signalements « occupée » encore actifs tombent
    update reports set expires_at = now()
    where room_id = p_room_id and kind = 'occupied' and expires_at > now();
  end if;

  insert into reports (user_id, room_id, kind, presence_id, note, expires_at)
  values (v_uid, p_room_id, p_kind, v_contested, nullif(trim(p_note), ''),
          case when p_kind = 'occupied'
               then now() + make_interval(mins => cfg_int('occupied_report_ttl_min'))
               else now() end)
  returning * into v_row;
  return v_row;
end $$;

-- État de toutes les salles à un instant donné.
-- status : 'class' (cours), 'dnd' (ne pas déranger), 'occupied' (signalée), 'shared' (présences ouvertes), 'free'
create function public.room_status(p_at timestamptz default now())
returns table (
  room_id text, building_id text, floor int, status text,
  class_module text, class_ends_at timestamptz,
  people int, dnd_until timestamptz,
  free_until timestamptz            -- début du prochain cours (null = plus de cours ce jour)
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
                     where c.room_id = r.id and not c.cancelled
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
                     where c.room_id = r.id and not c.cancelled and c.starts_at > p_at
                       and (c.starts_at at time zone 'Europe/Paris')::date
                           = (p_at at time zone 'Europe/Paris')::date) nxt on true
  where r.active
$$;

-- Salles utilisables sur tout le créneau [p_from, p_to) : pas de cours, pas de « ne pas déranger »,
-- pas signalée occupée. Les présences ouvertes sont indiquées (people).
create function public.free_rooms(p_from timestamptz, p_to timestamptz)
returns table (room_id text, building_id text, floor int, people int, free_until timestamptz)
language sql stable security invoker set search_path = public as $$
  select r.id, r.building_id, r.floor,
    coalesce((select sum(lp.group_size)::int from live_presences lp
              where lp.room_id = r.id and lp.mode = 'open'
                and tstzrange(lp.starts_at, lp.effective_end) && tstzrange(p_from, p_to)), 0),
    (select min(c.starts_at) from classes c
      where c.room_id = r.id and not c.cancelled and c.starts_at >= p_to
        and (c.starts_at at time zone 'Europe/Paris')::date = (p_to at time zone 'Europe/Paris')::date)
  from rooms r
  where r.active and r.bookable
    and not exists (select 1 from classes c where c.room_id = r.id and not c.cancelled
                    and tstzrange(c.starts_at, c.ends_at) && tstzrange(p_from, p_to))
    and not exists (select 1 from live_presences lp where lp.room_id = r.id and lp.mode = 'dnd'
                    and tstzrange(lp.starts_at, lp.effective_end) && tstzrange(p_from, p_to))
    and not exists (select 1 from reports rp where rp.room_id = r.id and rp.kind = 'occupied'
                    and tstzrange(rp.created_at, rp.expires_at) && tstzrange(p_from, p_to))
  order by r.building_id, r.floor, r.id
$$;

-- ---------------------------------------------------------------------------
-- Ingestion du scraper : remplace les cours d'une promo pour une semaine donnée
-- p_items : [{formadep_id, date:'2026-10-05', start:'08:00', end:'09:30', room_raw, room_code,
--             module, teacher, kind, cancelled, raw}]
-- ---------------------------------------------------------------------------
create function public.ingest_week(p_promo_id int, p_week_start date, p_items jsonb)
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
  select distinct c.room_raw from classes c
  where c.promo_id = p_promo_id and c.room_id is null and c.room_raw <> ''
    and c.starts_at >= (p_week_start::timestamp at time zone 'Europe/Paris')
    and c.starts_at <  ((p_week_start + 7)::timestamp at time zone 'Europe/Paris')
  on conflict (room_raw) do update set seen_count = u.seen_count + 1, last_seen = now();
  get diagnostics v_unmapped = row_count;

  return jsonb_build_object('deleted', v_deleted, 'inserted', v_inserted, 'unmapped_rooms', v_unmapped);
end $$;

-- Les fonctions d'écriture ne sont appelables que par les connectés ; l'ingestion par service_role seulement
revoke execute on function public.ingest_week from public, anon, authenticated;
grant execute on function public.ingest_week to service_role;
revoke execute on function public.start_presence, public.check_in, public.leave_presence,
  public.extend_presence, public.report_room from public, anon;
grant execute on function public.start_presence, public.check_in, public.leave_presence,
  public.extend_presence, public.report_room, public.room_status, public.free_rooms to authenticated;

-- Temps réel : l'appli écoute les présences et signalements
alter publication supabase_realtime add table public.presences, public.reports;
