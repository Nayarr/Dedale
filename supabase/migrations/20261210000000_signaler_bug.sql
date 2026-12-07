-- Signaler un bug de l'appli (écrans 59 à 61 des maquettes). Rien à voir avec les signalements de salle
-- (table reports) : ici l'étudiant décrit un bug, l'appli joint l'écran, la version et le navigateur.
-- L'équipe lit les signalements depuis le tableau de bord Supabase (service_role).

create table public.bug_reports (
  id              bigint generated always as identity primary key,
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  area            text not null check (area in ('accueil', 'salles', 'carte', 'edt', 'profs', 'connexion', 'autre')),
  description     text not null check (char_length(btrim(description)) between 3 and 2000),
  screenshot_path text,                                  -- objet du bucket bug-screenshots, « <user_id>/<fichier> »
  context         jsonb not null default '{}'::jsonb,    -- écran, version, navigateur, taille d'écran, erreur
  created_at      timestamptz not null default now(),
  resolved_at     timestamptz
);
create index bug_reports_open on public.bug_reports (created_at desc) where resolved_at is null;

alter table public.bug_reports enable row level security;
-- l'étudiant envoie ses signalements et relit les siens (numéro affiché après l'envoi), rien d'autre
create policy own_insert on public.bug_reports for insert to authenticated
  with check (
    user_id = auth.uid()
    and resolved_at is null
    and (screenshot_path is null or split_part(screenshot_path, '/', 1) = auth.uid()::text)
  );
create policy own_select on public.bug_reports for select to authenticated using (user_id = auth.uid());
revoke all on public.bug_reports from anon;
revoke update, delete on public.bug_reports from authenticated;

-- Captures d'écran : bucket privé, une image de 5 Mo au plus, rangée dans le dossier de l'utilisateur
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bug-screenshots', 'bug-screenshots', false, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy bug_screenshots_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'bug-screenshots' and (storage.foldername(name))[1] = auth.uid()::text);
