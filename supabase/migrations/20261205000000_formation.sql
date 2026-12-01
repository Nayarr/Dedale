-- Emploi du temps personnel : chacun indique sa formation (promo Formadep, groupe de TD, demi-groupe de TP).
-- Les groupes viennent des intitulés des séances : « FI1A-FI1A2-R1.05-SQL » = groupe FI1A, demi-groupe FI1A2.

alter table public.profiles
  add column promo_id int references public.promos(id) on delete set null,
  add column group_td text check (group_td ~ '^[A-Z0-9]{2,8}$'),
  add column group_tp text check (group_tp ~ '^[A-Z0-9]{2,8}$');

-- Seule la formation est modifiable par l'utilisateur (le nom affiché reste bloqué).
grant update (promo_id, group_td, group_tp) on public.profiles to authenticated;
create policy update_own_formation on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- Intitulés distincts des séances d'une promo (pour en déduire ses groupes), avec leur nombre.
create function public.promo_modules(p_promo_id int)
returns table (module text, n bigint)
language sql stable set search_path = '' as $$
  select c.module, count(*) from public.classes c
  where c.promo_id = p_promo_id and not c.cancelled
  group by c.module
$$;
grant execute on function public.promo_modules(int) to authenticated;
