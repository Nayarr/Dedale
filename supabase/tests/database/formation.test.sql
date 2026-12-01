-- Formation pour l'emploi du temps (pgTAP) : supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into public.departments (id, name) values (32, 'Informatique') on conflict (id) do nothing;
insert into public.promos (id, department_id, name) values (9059, 32, 'BUT Info 1 (test)') on conflict (id) do nothing;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000f1', 'lea.martin@etu.u-pec.fr', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000f2', 'tom.petit@etu.u-pec.fr', 'authenticated', 'authenticated');
insert into public.classes (formadep_id, promo_id, room_raw, starts_at, ends_at, module) values
  (990001, 9059, 'INFO-016', now(), now() + interval '1 hour', 'FI1A-FI1A2-R1.05-SQL'),
  (990002, 9059, 'INFO-016', now(), now() + interval '1 hour', 'FI1A-FI1A2-R1.05-SQL'),
  (990003, 9059, 'INFO-017', now(), now() + interval '1 hour', 'FI1B-R1.01-Dev');

select is((select promo_id from public.profiles where id = '00000000-0000-0000-0000-0000000000f1'), null, 'nouveau compte : pas de formation');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000f1","role":"authenticated"}';

select lives_ok(
  $$update public.profiles set promo_id = 9059, group_td = 'FI1A', group_tp = 'FI1A2' where id = '00000000-0000-0000-0000-0000000000f1'$$,
  'on choisit sa formation');
select throws_ok(
  $$update public.profiles set group_td = 'pas un groupe !' where id = '00000000-0000-0000-0000-0000000000f1'$$,
  '23514', null, 'code de groupe invalide refusé');
update public.profiles set group_td = 'FI1B' where id = '00000000-0000-0000-0000-0000000000f2';
select throws_ok(
  $$update public.profiles set display_name = 'Le Boss' where id = '00000000-0000-0000-0000-0000000000f1'$$,
  '42501', null, 'le nom reste bloqué');
select results_eq(
  $$select module, n from public.promo_modules(9059) order by module$$,
  $$values ('FI1A-FI1A2-R1.05-SQL'::text, 2::bigint), ('FI1B-R1.01-Dev'::text, 1::bigint)$$,
  'intitulés distincts de la promo, avec leur nombre');
reset role;

select is((select group_tp from public.profiles where id = '00000000-0000-0000-0000-0000000000f1'), 'FI1A2', 'formation enregistrée');
select is((select group_td from public.profiles where id = '00000000-0000-0000-0000-0000000000f2'), null, 'impossible de changer la formation de quelqu''un d''autre');

select * from finish();
rollback;
