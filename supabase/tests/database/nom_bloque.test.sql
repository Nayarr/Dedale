-- Nom affiché bloqué « Prénom N. » (pgTAP) : supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

select is(public.display_name_from_email('rayan.oughlis@etu.u-pec.fr'), 'Rayan O.', 'prénom + initiale du nom');
select is(public.display_name_from_email('jean-pierre.dupont@etu.u-pec.fr'), 'Jean-Pierre D.', 'prénom composé');
select is(public.display_name_from_email('marie.claire.martin@u-pec.fr'), 'Marie M.', 'plusieurs points : le dernier morceau est le nom');
select is(public.display_name_from_email('lea.durand2@etu.u-pec.fr'), 'Lea D.', 'chiffres retirés');
select is(public.display_name_from_email('jdupont@u-pec.fr'), 'Jdupont', 'pas de point : juste l''identifiant');
select is(public.display_name_from_email('Tom_Petit@etu.u-pec.fr'), 'Tom P.', 'majuscules et tiret bas');
select is(public.display_name_from_email('1@etu.u-pec.fr'), 'Étudiant', 'rien d''exploitable : nom générique');

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000b1', 'bob.leroy@etu.u-pec.fr', 'authenticated', 'authenticated');

select is((select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000000b1'), 'Bob L.',
  'nouveau compte : nom calculé depuis l''adresse');
select isnt((select onboarded_at from public.profiles where id = '00000000-0000-0000-0000-0000000000b1'), null,
  'nouveau compte : plus d''écran pseudo à passer');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok(
  $$update public.profiles set display_name = 'Le Boss' where id = '00000000-0000-0000-0000-0000000000b1'$$,
  '42501', null, 'impossible de changer son nom');
reset role;

select is((select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000000b1'), 'Bob L.',
  'le nom n''a pas bougé');

select * from finish();
rollback;
