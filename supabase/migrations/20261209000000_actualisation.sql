-- Bouton « Actualiser » de l'emploi du temps : une demande relance la récupération Formadep d'une seule
-- semaine d'une promo (fonction refresh-week -> workflow Scrape). Au plus une demande toutes les 5 minutes
-- par semaine et par promo, quel que soit le nombre d'étudiants qui appuient.
create table public.refresh_requests (
  promo_id     int  not null references public.promos (id) on delete cascade,
  week_start   date not null,                -- lundi de la semaine
  requested_at timestamptz not null default now(),
  requested_by uuid references auth.users (id) on delete set null,
  primary key (promo_id, week_start)
);
alter table public.refresh_requests enable row level security;  -- aucune politique : service_role seulement
revoke all on public.refresh_requests from anon, authenticated;

-- Réserve une actualisation : true si acceptée, false si une a déjà été demandée il y a moins de 5 minutes.
create function public.claim_refresh(p_promo_id int, p_week_start date, p_user uuid)
returns boolean
language plpgsql security definer set search_path = public as $$
declare v_ok boolean;
begin
  insert into refresh_requests as r (promo_id, week_start, requested_at, requested_by)
  values (p_promo_id, p_week_start, now(), p_user)
  on conflict (promo_id, week_start) do update
    set requested_at = now(), requested_by = excluded.requested_by
    where r.requested_at < now() - interval '5 minutes'
  returning true into v_ok;
  return coalesce(v_ok, false);
end $$;
revoke execute on function public.claim_refresh from public, anon, authenticated;

-- Date de la dernière récupération des séances d'une semaine (l'appli attend qu'elle change)
create function public.week_scraped_at(p_promo_id int, p_week_start date)
returns timestamptz
language sql stable security definer set search_path = public as $$
  select max(scraped_at) from classes
  where promo_id = p_promo_id
    and starts_at >= (p_week_start::timestamp at time zone 'Europe/Paris')
    and starts_at <  ((p_week_start + 7)::timestamp at time zone 'Europe/Paris')
$$;
revoke execute on function public.week_scraped_at from public, anon;
grant execute on function public.week_scraped_at to authenticated;
