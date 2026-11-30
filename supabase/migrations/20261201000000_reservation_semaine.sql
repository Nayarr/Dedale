-- Réserver une salle n'importe quand dans la semaine en cours (et plus seulement dans l'heure).
--
-- - Horizon : jusqu'au dimanche soir de la semaine en cours (presence_max_weeks_ahead = 0 ;
--   1 ouvrirait aussi la semaine suivante).
-- - Une personne peut avoir plusieurs réservations, à condition qu'elles ne se chevauchent pas,
--   et au plus presence_max_upcoming à venir (contre l'accaparement des salles).
-- - Rien ne change sur place : « on y est » dans les 15 min après le début, sinon la salle est libérée.
-- - Un cours ajouté après coup dans Formadep reprend la main sur les réservations (déclencheur).

-- Fin effective : une présence pas encore validée occupe tout son créneau tant que le délai
-- de validation n'est pas dépassé (avant, elle ne comptait que pour ses 15 premières minutes,
-- ce qui laissait réserver par-dessus une réservation à venir).
create or replace function public.presence_effective_end(p public.presences) returns timestamptz
language sql stable as $$
  select least(
    p.ends_at,
    coalesce(p.ended_at, 'infinity'),
    case when p.checked_in_at is null
              and now() >= p.starts_at + make_interval(mins => public.cfg_int('presence_checkin_grace_min'))
         then p.starts_at + make_interval(mins => public.cfg_int('presence_checkin_grace_min'))
         else 'infinity' end
  )
$$;

delete from public.app_config where key = 'presence_max_advance_min';
insert into public.app_config (key, value) values
  ('presence_max_weeks_ahead', '0'),   -- 0 : semaine en cours seulement
  ('presence_max_upcoming', '5')       -- réservations à venir par personne
on conflict (key) do update set value = excluded.value;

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

-- Un cours publié après une réservation reprend la main :
-- réservation qui commencerait pendant le cours = annulée ; qui déborderait dessus = raccourcie.
create function public.classes_take_over_presences() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.cancelled or new.room_id is null then return null; end if;
  update presences set ended_at = now(), end_reason = 'cancelled'
   where room_id = new.room_id and ended_at is null and starts_at > now()
     and starts_at >= new.starts_at and starts_at < new.ends_at;
  update presences set ends_at = new.starts_at
   where room_id = new.room_id and ended_at is null
     and starts_at < new.starts_at and ends_at > new.starts_at;
  return null;
end $$;

create trigger classes_take_over_presences after insert on public.classes
  for each row execute function public.classes_take_over_presences();
