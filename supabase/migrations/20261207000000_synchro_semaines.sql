-- Date de la dernière récupération réussie de chaque semaine de chaque promo.
-- Écrite par le scraper après chaque semaine ingérée ; l'appli l'affiche (« Mis à jour il y a 12 min »).
create table public.week_syncs (
  promo_id   int  not null references public.promos (id) on delete cascade,
  week_start date not null,                 -- lundi de la semaine
  synced_at  timestamptz not null default now(),
  primary key (promo_id, week_start)
);

alter table public.week_syncs enable row level security;
create policy read_all on public.week_syncs for select to authenticated using (true);
-- seul le scraper (service_role, qui passe outre la RLS) écrit
revoke insert, update, delete on public.week_syncs from anon, authenticated;
