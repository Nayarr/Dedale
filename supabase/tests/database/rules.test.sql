-- Tests des règles métier (pgTAP) : supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(46);

-- Ces tests réservent « maintenant » : sans horaires d'ouverture (annulé par le rollback),
-- ils passent à toute heure. Les horaires sont testés dans horaires.test.sql.
delete from app_config where key in ('iut_opening', 'iut_closing');

-- ---------------------------------------------------------------------------
-- Comptes
-- ---------------------------------------------------------------------------
select ok(
  public.hook_before_user_created('{"user":{"email":"pirate@gmail.com"}}') ? 'error',
  'hook : adresse non universitaire refusée');
select is(
  public.hook_before_user_created('{"user":{"email":"Alice@etu.u-pec.fr"}}'), '{}'::jsonb,
  'hook : adresse @etu.u-pec.fr acceptée');
select ok(
  public.hook_before_user_created('{"user":{"email":"x@evil-u-pec.fr"}}') ? 'error',
  'hook : domaine ressemblant refusé');

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000000a', 'alice@etu.u-pec.fr', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000b', 'bob@etu.u-pec.fr',   'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000c', 'carol@etu.u-pec.fr', 'authenticated', 'authenticated');

select is((select display_name from profiles where id = '00000000-0000-0000-0000-00000000000a'), 'Alice',
  'profil créé automatiquement avec le prénom tiré de l''adresse');

-- Cours de test : INFO-016 occupée maintenant, INFO-017 a cours dans 1h
insert into promos (id, department_id, name) values (59, 32, 'BUT Info 1') on conflict (id) do nothing;
insert into classes (formadep_id, promo_id, room_raw, room_id, starts_at, ends_at, module) values
  (1, 59, 'INFO-016', 'INFO-016', now() - interval '30 min', now() + interval '1 hour', 'R1.01-Dev'),
  (2, 59, 'INFO-017', 'INFO-017', now() + interval '1 hour', now() + interval '3 hours', 'R1.02-Web');

-- ---------------------------------------------------------------------------
-- Alice (mode ouvert)
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
set local role authenticated;

select throws_ok(
  $$ insert into presences (user_id, room_id, mode, starts_at, ends_at)
     values (auth.uid(), 'INFO-002', 'open', now(), now() + interval '1 hour') $$,
  '42501', null, 'RLS : insertion directe interdite, il faut passer par start_presence');

select throws_like(
  $$ select start_presence('INFO-016', 'open', now() + interval '1 hour') $$,
  'Cours dans cette salle%', 'impossible de s''installer pendant un cours');

select throws_like(
  $$ select start_presence('INFO-002', 'open', now() + interval '13 hours') $$,
  'Durée maximale%', 'durée maximale : une journée (plus de plafond de 2 h)');

select throws_like(
  $$ select start_presence('INFO-002', 'open',
       ((date_trunc('week', now() at time zone 'Europe/Paris') + interval '7 days 11 hours') at time zone 'Europe/Paris'),
       ((date_trunc('week', now() at time zone 'Europe/Paris') + interval '7 days 10 hours') at time zone 'Europe/Paris')) $$,
  'On ne peut réserver que jusqu''à dimanche%', 'pas de réservation pour la semaine prochaine');

select throws_like(
  $$ select start_presence('CH-025', 'open', now() + interval '1 hour') $$,
  'Salle indisponible%', 'labo de TP non réservable');

select is(
  (select ends_at from start_presence('INFO-017', 'open', now() + interval '2 hours', null, 3, 'révisions')),
  now() + interval '1 hour', 'la présence est coupée au début du cours suivant');

select isnt((select checked_in_at from presences where user_id = auth.uid()), null,
  'présence immédiate = validée sur place directement');

select throws_like(
  $$ select start_presence('INFO-002', 'open', now() + interval '1 hour') $$,
  'Tu as déjà une présence sur ce créneau%', 'pas deux présences en même temps');

select is((select status from room_status() where room_id = 'INFO-017'), 'shared', 'room_status : salle partagée');
select is((select people from room_status() where room_id = 'INFO-017'), 3, 'room_status : 3 personnes');
select is((select status from room_status() where room_id = 'INFO-016'), 'class', 'room_status : cours en cours');
select is((select status from room_status() where room_id = 'INFO-002'), 'free', 'room_status : salle libre');
select ok(exists (select 1 from free_rooms(now(), now() + interval '30 min') where room_id = 'INFO-017' and people = 3),
  'free_rooms : salle partagée proposée avec le nombre de personnes');
select ok(not exists (select 1 from free_rooms(now(), now() + interval '30 min') where room_id = 'INFO-016'),
  'free_rooms : salle en cours exclue');

-- ---------------------------------------------------------------------------
-- Bob (ne pas déranger)
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);

select throws_like(
  $$ select start_presence('INFO-017', 'dnd', now() + interval '30 min') $$,
  '%déjà du monde%', '« ne pas déranger » impossible s''il y a déjà des gens');

select lives_ok(
  $$ select start_presence('INFO-002', 'dnd', now() + interval '90 min', null, 4, 'SAE au calme') $$,
  'Bob passe INFO-002 en « ne pas déranger »');
select is((select status from room_status() where room_id = 'INFO-002'), 'dnd', 'room_status : ne pas déranger');
select ok(not exists (select 1 from free_rooms(now(), now() + interval '30 min') where room_id = 'INFO-002'),
  'free_rooms : salle « ne pas déranger » exclue');

-- Carol essaie de rejoindre en mode ouvert
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}', true);
select throws_like(
  $$ select start_presence('INFO-002', 'open', now() + interval '30 min') $$,
  '%ne pas être dérangé%', 'on ne rejoint pas un groupe « ne pas déranger »');

-- Carol arrive et la salle est vide : un seul signalement suffit
select lives_ok($$ select report_room('INFO-002', 'empty') $$, 'signalement « personne ici »');
reset role;
select is((select end_reason from presences where user_id = '00000000-0000-0000-0000-00000000000b'), 'contested',
  'la présence « ne pas déranger » de Bob est annulée (contestée)');
select is((select presence_id from reports where kind = 'empty'),
  (select id from presences where user_id = '00000000-0000-0000-0000-00000000000b'),
  'le signalement référence la présence contestée');
set local role authenticated;
select is((select status from room_status() where room_id = 'INFO-002'), 'free', 'INFO-002 redevient libre');

-- Signalement « occupée » (des gens sans l'appli)
select lives_ok($$ select report_room('INFO-018', 'occupied', 'groupe de L3') $$, 'signalement « occupée »');
select is((select status from room_status() where room_id = 'INFO-018'), 'occupied', 'room_status : signalée occupée');
select ok(not exists (select 1 from free_rooms(now(), now() + interval '30 min') where room_id = 'INFO-018'),
  'free_rooms : salle signalée occupée exclue');
select throws_like(
  $$ select start_presence('INFO-018', 'dnd', now() + interval '30 min') $$,
  'Salle signalée occupée', '« ne pas déranger » impossible dans une salle signalée occupée');
select lives_ok($$ select report_room('INFO-018', 'empty') $$, '« personne ici » efface le signalement « occupée »');
select is((select status from room_status() where room_id = 'INFO-018'), 'free', 'INFO-018 redevient libre');

-- ---------------------------------------------------------------------------
-- Alice part plus tôt que prévu
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
select is((select end_reason from leave_presence((select id from presences where user_id = auth.uid()))), 'left',
  '« on part » : départ anticipé enregistré');
select is((select status from room_status() where room_id = 'INFO-017'), 'free', 'INFO-017 libérée après le départ');
select lives_ok($$ select start_presence('INFO-013', 'open', now() + interval '1 hour') $$,
  'après être partie, Alice peut annoncer une nouvelle présence');

-- Un autre utilisateur ne peut pas toucher à la présence d'Alice
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}', true);
select throws_like(
  $$ select leave_presence((select id from presences where room_id = 'INFO-013')) $$,
  'Présence introuvable', 'impossible de terminer la présence de quelqu''un d''autre');
reset role;

-- ---------------------------------------------------------------------------
-- Expiration sans validation, blocage après abus
-- ---------------------------------------------------------------------------
insert into presences (user_id, room_id, mode, starts_at, ends_at) values
  ('00000000-0000-0000-0000-00000000000c', 'INFO-019', 'open', now() - interval '20 min', now() + interval '1 hour');
select ok(not exists (select 1 from live_presences where room_id = 'INFO-019'),
  'présence non validée 15 min après le début : expirée');

insert into presences (user_id, room_id, mode, starts_at, ends_at, ended_at, end_reason)
select '00000000-0000-0000-0000-00000000000b', 'RT-001', 'dnd', now() - interval '1 day', now() - interval '23 hours',
       now() - interval '23 hours', 'contested' from generate_series(1, 2);
insert into presences (user_id, room_id, mode, starts_at, ends_at, checked_in_at) values
  ('00000000-0000-0000-0000-00000000000b', 'RT-007', 'dnd', now(), now() + interval '1 hour', now());
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$ select report_room('RT-007', 'empty') $$, '3e contestation de Bob');
reset role;
select ok((select dnd_banned_until > now() from profiles where id = '00000000-0000-0000-0000-00000000000b'),
  '3 présences contestées en 30 jours : « ne pas déranger » bloqué pour Bob');

-- ---------------------------------------------------------------------------
-- Ingestion du scraper
-- ---------------------------------------------------------------------------
select is(
  public.ingest_week(59, '2026-10-05', '[
    {"formadep_id":10,"date":"2026-10-05","start":"09:45","end":"12:45","room_raw":"INFO-017","room_code":"INFO-017","module":"R1.02-Web","teacher":"TALLERIE"},
    {"formadep_id":11,"date":"2026-10-06","start":"08:00","end":"09:30","room_raw":"RT-006_006BIS","room_code":"RT-006","module":"R1.04"},
    {"formadep_id":12,"date":"2026-10-06","start":"14:00","end":"15:30","room_raw":"Salle 999","room_code":"CH-999","module":"R1.05"},
    {"formadep_id":13,"date":"2026-10-07","start":"14:00","end":"15:30","room_raw":"DISTANCIEL","room_code":null,"module":"R1.06"}
  ]') ->> 'inserted', '4', 'ingest_week : 4 séances insérées');
select is((select starts_at from classes where formadep_id = 10), '2026-10-05 09:45:00+02'::timestamptz,
  'ingest_week : heure de Paris convertie (heure d''été)');
select ok(exists (select 1 from unknown_rooms where room_raw = 'CH-999'), 'ingest_week : salle inconnue journalisée');
select ok(not exists (select 1 from unknown_rooms where room_raw = 'DISTANCIEL'), 'ingest_week : « DISTANCIEL » n''est pas une salle inconnue');
select is(
  public.ingest_week(59, '2026-10-05', '[{"formadep_id":10,"date":"2026-10-05","start":"09:45","end":"12:45","room_raw":"INFO-017","room_code":"INFO-017","module":"R1.02-Web","cancelled":true}]')
  ->> 'deleted', '4', 'ingest_week : la semaine est remplacée');
select is((select count(*) from classes where promo_id = 59 and starts_at < '2026-10-12'), 1::bigint,
  'ingest_week : une seule séance après remplacement');

select * from finish();
rollback;
