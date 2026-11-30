-- Première connexion retenue en base (pgTAP) : supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000b1', 'bob@etu.u-pec.fr', 'authenticated', 'authenticated');

select is((select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000000b1'), 'bob',
  'profil créé avec le pseudo suggéré');
select is((select onboarded_at from public.profiles where id = '00000000-0000-0000-0000-0000000000b1'), null,
  'nouveau compte : pseudo pas encore validé');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
update public.profiles set display_name = 'bob' where id = '00000000-0000-0000-0000-0000000000b1';
reset role;

select isnt((select onboarded_at from public.profiles where id = '00000000-0000-0000-0000-0000000000b1'), null,
  'valider son pseudo (même inchangé) marque la première connexion comme faite');

create temp table t as select onboarded_at from public.profiles where id = '00000000-0000-0000-0000-0000000000b1';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
update public.profiles set display_name = 'Bobby' where id = '00000000-0000-0000-0000-0000000000b1';
reset role;
select is((select onboarded_at from public.profiles where id = '00000000-0000-0000-0000-0000000000b1'), (select onboarded_at from t),
  'changer de pseudo ensuite ne modifie pas la date de première connexion');

select * from finish();
rollback;
