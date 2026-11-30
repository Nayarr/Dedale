-- Salle à cloison mobile 006 / 006 bis (pgTAP) : supabase test db
-- Réservée en entier, mais les profs restent retrouvés dans la partie exacte.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000e1', 'erin@etu.u-pec.fr', 'authenticated', 'authenticated');
insert into promos (id, department_id, name) values (58, 14, 'BUT RT 1') on conflict (id) do nothing;
update app_config set value = '1' where key = 'presence_max_weeks_ahead';

create function pg_temp.t(d int, h numeric) returns timestamptz language sql stable as $$
  select (date_trunc('week', now() at time zone 'Europe/Paris') + make_interval(days => 7 + d)
          + make_interval(secs => h * 3600)) at time zone 'Europe/Paris'
$$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e1","role":"authenticated"}', true);

select ok((select bookable from rooms where id = 'RT-006-006BIS'), 'la salle entière est réservable');
select ok(not (select bookable from rooms where id = 'RT-006') and not (select bookable from rooms where id = 'RT-006BIS'),
  'la 006 et la 006 bis seules ne le sont pas');
select is((select room_id from room_aliases where alias = 'RT-006_006BIS'), 'RT-006-006BIS',
  'Formadep « RT-006_006BIS » = la salle entière');
select throws_like($$ select start_presence('RT-006BIS', 'open', pg_temp.t(0, 11), pg_temp.t(0, 10)) $$,
  'Salle indisponible%', 'on ne réserve pas la 006 bis seule');

-- Cours en 006 bis seule, lundi prochain 8:00-10:00
insert into classes (formadep_id, promo_id, room_raw, room_id, starts_at, ends_at, module, teacher) values
  (951, 58, 'RT-006BIS', 'RT-006BIS', pg_temp.t(0, 8), pg_temp.t(0, 10), 'R101 Réseaux', 'DUPONT');
select is((select status from room_status(pg_temp.t(0, 9)) where room_id = 'RT-006-006BIS'), 'class',
  'cours en 006 bis : la salle entière est occupée');
select is((select status from room_status(pg_temp.t(0, 9)) where room_id = 'RT-006'), 'free',
  'cours en 006 bis : la 006 seule reste libre');
select ok(not exists (select 1 from free_rooms(pg_temp.t(0, 9), pg_temp.t(0, 9.5)) where room_id = 'RT-006-006BIS'),
  'free_rooms : salle entière exclue pendant le cours en 006 bis');
select throws_like($$ select start_presence('RT-006-006BIS', 'open', pg_temp.t(0, 10), pg_temp.t(0, 9)) $$,
  'Cours dans cette salle%', 'réserver la salle entière pendant un cours en 006 bis : refusé');
select is((select room_id from teacher_classes('Dupont', pg_temp.t(0, 0), pg_temp.t(1, 0))), 'RT-006BIS',
  'recherche de prof : on dit 006 bis, pas la salle entière');

-- Cours dans la salle entière : visible aussi dans chaque partie
insert into classes (formadep_id, promo_id, room_raw, room_id, starts_at, ends_at, module) values
  (952, 58, 'RT-006_006BIS', 'RT-006-006BIS', pg_temp.t(0, 13), pg_temp.t(0, 15), 'Amphi déplié');
select is((select status from room_status(pg_temp.t(0, 14)) where room_id = 'RT-006'), 'class',
  'cours dans la salle entière : la 006 est occupée');

-- Un cours publié après coup dans une partie reprend la main sur la réservation de la salle entière
select lives_ok($$ select start_presence('RT-006-006BIS', 'open', pg_temp.t(1, 12), pg_temp.t(1, 10)) $$,
  'réserver la salle entière mardi 10:00-12:00');
insert into classes (formadep_id, promo_id, room_raw, room_id, starts_at, ends_at, module) values
  (953, 58, 'RT-006', 'RT-006', pg_temp.t(1, 11), pg_temp.t(1, 12), 'Nouveau cours en 006');
select is((select ends_at from presences where room_id = 'RT-006-006BIS' and user_id = auth.uid()), pg_temp.t(1, 11),
  'cours ajouté en 006 : réservation de la salle entière raccourcie');

select * from finish();
rollback;
