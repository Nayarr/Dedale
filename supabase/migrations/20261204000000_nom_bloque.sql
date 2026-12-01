-- Nom affiché bloqué : « Prénom N. », calculé à partir de l'adresse universitaire (prenom.nom@etu.u-pec.fr).
-- Plus de pseudo libre : personne ne peut se cacher derrière un faux nom ni en changer.

-- « jean-pierre.dupont2@etu.u-pec.fr » -> « Jean-Pierre D. » ; sans nom (« jdupont@… ») -> « Jdupont ».
create function public.display_name_from_email(p_email text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v_local text := lower(split_part(coalesce(p_email, ''), '@', 1));
  v_first text;
  v_last  text;
  v_name  text;
begin
  -- chiffres et séparateurs parasites retirés (« prenom.nom2 », « prenom_nom »)
  v_local := regexp_replace(replace(v_local, '_', '.'), '[0-9]+', '', 'g');
  v_first := trim(both '-' from split_part(v_local, '.', 1));
  -- dernier morceau = nom (gère « prenom.second-prenom.nom »)
  v_last := trim(both '-' from regexp_replace(v_local, '^.*\.', ''));
  if v_last = v_first then
    v_last := '';
  end if;
  v_name := initcap(v_first) || case when v_last <> '' then ' ' || upper(left(v_last, 1)) || '.' else '' end;
  if char_length(v_name) < 2 then
    v_name := 'Étudiant';
  end if;
  return left(v_name, 32);
end $$;

-- Nouveau compte : nom calculé, première connexion terminée d'office (plus d'écran pseudo).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name, onboarded_at)
  values (new.id, public.display_name_from_email(new.email), now());
  return new;
end $$;

-- Plus aucune colonne du profil n'est modifiable par l'utilisateur.
drop trigger if exists profiles_mark_onboarded on public.profiles;
drop function if exists public.profiles_mark_onboarded();
revoke update on public.profiles from authenticated, anon;
drop policy if exists update_own on public.profiles;

-- Comptes existants : nom recalculé depuis l'e-mail, pseudos libres effacés.
update public.profiles p
set display_name = public.display_name_from_email(u.email),
    onboarded_at = coalesce(p.onboarded_at, p.created_at)
from auth.users u
where u.id = p.id;
