-- Détection des changements de cours à l'ingestion et file des notifications push (pgTAP) : supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into departments (id, name) values (32, 'Informatique') on conflict (id) do nothing;
insert into promos (id, department_id, name) values (9070, 32, 'BUT Info 1 (test notifs)') on conflict (id) do nothing;

-- semaine à venir (les changements de séances passées sont ignorés)
select is(
  public.ingest_week(9070, '2030-01-07', '[
    {"formadep_id":1,"date":"2030-01-07","start":"08:00","end":"10:00","room_raw":"INFO-017","room_code":"INFO-017","module":"FI1A-FI1A1-R1.01-Dev"},
    {"formadep_id":2,"date":"2030-01-07","start":"10:15","end":"12:15","room_raw":"INFO-016","room_code":"INFO-016","module":"FI1A-R1.05-SQL"},
    {"formadep_id":3,"date":"2030-01-08","start":"14:00","end":"16:00","room_raw":"RT-109","room_code":"RT-109","module":"FI1A-R1.04-Systeme"},
    {"formadep_id":4,"date":"2030-01-09","start":"08:00","end":"10:00","room_raw":"INFO-017","room_code":"INFO-017","module":"FI1A-R1.06-Maths"}
  ]') ->> 'changes', '0', 'première récupération de la semaine : aucun changement signalé');

select is(
  public.ingest_week(9070, '2030-01-07', '[
    {"formadep_id":1,"date":"2030-01-07","start":"08:00","end":"10:00","room_raw":"RT-109","room_code":"RT-109","module":"FI1A-FI1A1-R1.01-Dev"},
    {"formadep_id":2,"date":"2030-01-07","start":"13:30","end":"15:30","room_raw":"INFO-016","room_code":"INFO-016","module":"FI1A-R1.05-SQL"},
    {"formadep_id":3,"date":"2030-01-08","start":"14:00","end":"16:00","room_raw":"RT-109","room_code":"RT-109","module":"FI1A-R1.04-Systeme","cancelled":true},
    {"formadep_id":5,"date":"2030-01-10","start":"08:00","end":"10:00","room_raw":"INFO-017","room_code":"INFO-017","module":"FI1A-R1.07-Anglais"}
  ]') ->> 'changes', '5', 'deuxième récupération : 5 changements');

select is((select old -> 'rooms' ->> 0 || ' -> ' || (new -> 'rooms' ->> 0) from class_changes where promo_id = 9070 and kind = 'room'),
  'INFO-017 -> RT-109', 'changement de salle');
select is((select new ->> 'starts_at' from class_changes where promo_id = 9070 and kind = 'time')::timestamptz,
  '2030-01-07 13:30+01'::timestamptz, 'changement d''horaire (nouvel horaire)');
select is((select module from class_changes where promo_id = 9070 and kind = 'cancelled'), 'FI1A-R1.04-Systeme', 'cours annulé');
select is((select module from class_changes where promo_id = 9070 and kind = 'removed'), 'FI1A-R1.06-Maths', 'cours retiré');
select is((select module from class_changes where promo_id = 9070 and kind = 'added'), 'FI1A-R1.07-Anglais', 'cours ajouté');

select is(
  public.ingest_week(9070, '2030-01-07', '[]') ->> 'changes', '0',
  'page vide (semaine dépubliée, panne) : pas d''annulations en rafale');

-- semaine passée : rien
select public.ingest_week(9070, '2020-01-06', '[{"formadep_id":7,"date":"2020-01-06","start":"08:00","end":"10:00","room_raw":"INFO-017","room_code":"INFO-017","module":"FI1A-R1.01-Dev"}]');
select is(
  public.ingest_week(9070, '2020-01-06', '[{"formadep_id":7,"date":"2020-01-06","start":"08:00","end":"10:00","room_raw":"RT-109","room_code":"RT-109","module":"FI1A-R1.01-Dev"}]') ->> 'changes',
  '0', 'séance passée : pas de notification');

-- destinataires : étudiants de la promo abonnés
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000d1', 'dina@etu.u-pec.fr', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000d2', 'eli@etu.u-pec.fr',  'authenticated', 'authenticated');
update profiles set promo_id = 9070, group_td = 'FI1A', group_tp = 'FI1A1' where id in
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d2');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$ insert into push_subscriptions (endpoint, p256dh, auth) values ('https://push.test/d1', 'k', 'a') $$,
  'un étudiant enregistre son abonnement');
select throws_ok($$ insert into push_subscriptions (endpoint, user_id, p256dh, auth)
  values ('https://push.test/x', '00000000-0000-0000-0000-0000000000d2', 'k', 'a') $$,
  '42501', null, 'pas d''abonnement au nom d''un autre');
select throws_ok($$ select count(*) from class_changes $$, '42501', null, 'les changements ne sont pas lisibles par les étudiants');
reset role;

select is((select count(distinct change_id) from pending_push() where promo_id = 9070 and endpoint = 'https://push.test/d1'), 5::bigint,
  'file d''envoi : les 5 changements pour l''appareil abonné (Eli, sans abonnement, n''y est pas)');

select * from finish();
rollback;
