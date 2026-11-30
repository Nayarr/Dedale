-- Pseudo choisi une fois pour toutes : la base retient si l'utilisateur a validé son pseudo,
-- au lieu du seul navigateur (localStorage), pour ne pas le redemander sur un autre appareil.

alter table public.profiles add column onboarded_at timestamptz;

-- Valider son pseudo (même en gardant la suggestion) = première connexion terminée.
-- Seule display_name est modifiable par l'utilisateur ; ce déclencheur remplit onboarded_at.
create function public.profiles_mark_onboarded() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.onboarded_at := coalesce(old.onboarded_at, now());
  return new;
end $$;

create trigger profiles_mark_onboarded before update of display_name on public.profiles
  for each row execute function public.profiles_mark_onboarded();

-- Comptes existants : ceux dont le pseudo n'est plus celui généré à l'inscription l'ont déjà choisi.
update public.profiles p
set onboarded_at = p.created_at
from auth.users u
where u.id = p.id
  and p.display_name is distinct from left(coalesce(nullif(split_part(u.email, '@', 1), ''), 'etudiant'), 32);
