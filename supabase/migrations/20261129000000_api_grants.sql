-- Droits des rôles de l'API, écrits explicitement.
-- Les projets Supabase récents n'ouvrent plus d'office les objets du schéma public à anon, authenticated
-- et service_role (le Supabase local, lui, le fait encore). On accorde ce que donnait l'ancien défaut :
-- la vraie barrière reste la RLS, active sur toutes les tables (les vues sont en security_invoker).
-- Sans effet en local, où ces droits existent déjà.

grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to anon, authenticated, service_role;
grant usage, select on all sequences in schema public to anon, authenticated, service_role;

-- Profils : l'utilisateur ne modifie que son pseudo (comme dans 20261120000000_schema.sql).
revoke update on public.profiles from authenticated;
grant update (display_name) on public.profiles to authenticated;

-- service_role (scraper, health check) exécute toutes les fonctions ; les autres rôles gardent
-- les droits fonction par fonction posés dans les migrations précédentes.
grant execute on all functions in schema public to service_role;

-- Objets créés par les prochaines migrations.
alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated, service_role;
alter default privileges in schema public grant usage, select on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to service_role;
