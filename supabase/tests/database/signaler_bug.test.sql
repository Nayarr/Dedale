-- Signaler un bug (pgTAP) : supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000c1', 'chloe.martin@etu.u-pec.fr', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c2', 'david.roux@etu.u-pec.fr', 'authenticated', 'authenticated');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}';

select lives_ok(
  $$insert into public.bug_reports (area, description, context)
    values ('edt', 'Quand je change de jour, la liste reste vide.', '{"path":"/edt"}')$$,
  'un étudiant envoie un bug');
select is((select user_id from public.bug_reports where area = 'edt'), '00000000-0000-0000-0000-0000000000c1'::uuid,
  'le bug est rangé à son nom');
select lives_ok(
  $$insert into public.bug_reports (area, description, screenshot_path)
    values ('carte', 'La carte reste blanche', '00000000-0000-0000-0000-0000000000c1/capture.png')$$,
  'avec une capture dans son dossier');
select throws_ok(
  $$insert into public.bug_reports (area, description, screenshot_path)
    values ('carte', 'La carte reste blanche', '00000000-0000-0000-0000-0000000000c2/capture.png')$$,
  '42501', null, 'pas avec la capture d''un autre');
select throws_ok(
  $$insert into public.bug_reports (user_id, area, description)
    values ('00000000-0000-0000-0000-0000000000c2', 'autre', 'Au nom de quelqu''un d''autre')$$,
  '42501', null, 'pas au nom d''un autre');
select throws_ok(
  $$insert into public.bug_reports (area, description) values ('cantine', 'Zone inconnue')$$,
  '23514', null, 'zone inconnue refusée');
select throws_ok(
  $$insert into public.bug_reports (area, description) values ('autre', '  ')$$,
  '23514', null, 'description vide refusée');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000c2","role":"authenticated"}';
select is((select count(*)::int from public.bug_reports), 0, 'on ne voit pas les bugs des autres');

reset role;
set local role anon;
select throws_ok(
  $$insert into public.bug_reports (area, description) values ('autre', 'Sans compte')$$,
  '42501', null, 'impossible sans être connecté');
reset role;

select * from finish();
rollback;
