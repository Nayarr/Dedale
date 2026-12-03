-- Réservations limitées aux heures d'ouverture de l'IUT : 8:00 - 19:30 (heure de Paris).
--
-- - Arrivée avant l'ouverture ou à partir de la fermeture : refusée.
-- - Départ après la fermeture : ramené à la fermeture (comme pour un cours qui commence).
-- - Prolongation sur place : pas au-delà de la fermeture.
-- Les horaires sont dans app_config (iut_opening / iut_closing) pour pouvoir les changer sans migration.
-- Sans ces deux clés, aucune limite d'horaire (iut_hours renvoie null, ignoré par least()).

insert into public.app_config (key, value) values
  ('iut_opening', '"08:00"'),
  ('iut_closing', '"19:30"')
on conflict (key) do update set value = excluded.value;

create or replace function public.cfg_time(p_key text) returns time
language sql stable as $$ select (value #>> '{}')::time from public.app_config where key = p_key $$;

-- Instant d'ouverture / de fermeture le jour (à Paris) de p_at.
create or replace function public.iut_hours(p_at timestamptz, out opens_at timestamptz, out closes_at timestamptz)
language sql stable as $$
  select ((p_at at time zone 'Europe/Paris')::date + cfg_time('iut_opening')) at time zone 'Europe/Paris',
         ((p_at at time zone 'Europe/Paris')::date + cfg_time('iut_closing')) at time zone 'Europe/Paris'
$$;

create or replace function public.start_presence(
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
  v_limit timestamptz := (date_trunc('week', now() at time zone 'Europe/Paris')
                          + make_interval(weeks => 1 + cfg_int('presence_max_weeks_ahead'))) at time zone 'Europe/Paris';
  v_class public.classes;
  v_mine  record;
  v_row   public.presences;
  v_hours record;
begin
  if v_uid is null then raise exception 'Non connecté' using errcode = '28000'; end if;
  if p_mode not in ('open', 'dnd') then raise exception 'Mode inconnu : %', p_mode; end if;
  if not exists (select 1 from rooms where id = p_room_id and active and bookable) then
    raise exception 'Salle indisponible dans l''application';
  end if;
  if v_start >= v_limit then
    raise exception 'On ne peut réserver que jusqu''à dimanche, pour la semaine en cours';
  end if;
  if v_end <= v_start then raise exception 'L''heure de fin doit être après l''heure de début'; end if;
  if v_end > v_start + make_interval(mins => cfg_int('presence_max_duration_min')) then
    raise exception 'Durée maximale : % min (prolongeable sur place)', cfg_int('presence_max_duration_min');
  end if;

  -- heures d'ouverture de l'IUT
  select * into v_hours from iut_hours(v_start);
  if v_start < v_hours.opens_at then
    raise exception 'L''IUT ouvre à % : réservation possible à partir de cette heure',
      to_char(cfg_time('iut_opening'), 'HH24:MI');
  end if;
  if v_start >= v_hours.closes_at then
    raise exception 'L''IUT ferme à % : plus de réservation après cette heure',
      to_char(cfg_time('iut_closing'), 'HH24:MI');
  end if;
  v_end := least(v_end, v_hours.closes_at);

  -- sérialise les écritures sur cette salle et sur cet utilisateur
  perform pg_advisory_xact_lock(hashtext('room:' || p_room_id));
  perform pg_advisory_xact_lock(hashtext('user:' || v_uid::text));

  -- le cours reprend toujours la main
  v_class := next_class_in(p_room_id, v_start, v_end);
  if v_class.id is not null then
    if v_class.starts_at <= v_start then
      raise exception 'Cours dans cette salle de % à %',
        to_char(v_class.starts_at at time zone 'Europe/Paris', 'HH24:MI'),
        to_char(v_class.ends_at at time zone 'Europe/Paris', 'HH24:MI');
    end if;
    v_end := v_class.starts_at;
  end if;

  -- pas deux présences en même temps pour une même personne
  select room_id, starts_at into v_mine from live_presences
   where user_id = v_uid and tstzrange(starts_at, effective_end) && tstzrange(v_start, v_end)
   order by starts_at limit 1;
  if found then
    raise exception 'Tu as déjà une présence sur ce créneau (% le % à %)', v_mine.room_id,
      to_char(v_mine.starts_at at time zone 'Europe/Paris', 'DD/MM'),
      to_char(v_mine.starts_at at time zone 'Europe/Paris', 'HH24:MI');
  end if;
  if v_start > now() and (select count(*) from live_presences where user_id = v_uid and starts_at > now())
       >= cfg_int('presence_max_upcoming') then
    raise exception 'Tu as déjà % réservations à venir : annule-en une pour en faire une autre', cfg_int('presence_max_upcoming');
  end if;

  if p_mode = 'dnd' then
    if exists (select 1 from profiles where id = v_uid and dnd_banned_until > now()) then
      raise exception 'Mode « ne pas déranger » temporairement bloqué pour ton compte';
    end if;
    if exists (select 1 from live_presences lp where lp.room_id = p_room_id
               and tstzrange(lp.starts_at, lp.effective_end) && tstzrange(v_start, v_end)) then
      raise exception 'Il y a déjà du monde prévu dans cette salle : mode « ne pas déranger » impossible';
    end if;
    if exists (select 1 from reports r where r.room_id = p_room_id and r.kind = 'occupied'
               and tstzrange(r.created_at, r.expires_at) && tstzrange(v_start, v_end)) then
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

-- Prolonger sur place (nouvelle fin limitée à now() + durée max, à la fermeture, et coupée par un cours)
create or replace function public.extend_presence(p_presence_id uuid, p_ends_at timestamptz) returns public.presences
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
  -- pas au-delà de la fermeture de l'IUT
  v_end := least(v_end, (select closes_at from iut_hours(v_row.starts_at)));
  if v_end <= v_row.ends_at then
    raise exception 'L''IUT ferme à % : impossible de prolonger', to_char(cfg_time('iut_closing'), 'HH24:MI');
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
