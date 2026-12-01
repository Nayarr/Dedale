-- Pauses entre deux cours et heure de départ libre (pgTAP) : supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000f1', 'fred@etu.u-pec.fr', 'authenticated', 'authenticated');
insert into promos (id, department_id, name) values (57, 32, 'BUT Info 2') on conflict (id) do nothing;
update app_config set value = '1' where key = 'presence_max_weeks_ahead';

create function pg_temp.t(d int, h numeric) returns timestamptz language sql stable as $$
  select (date_trunc('week', now() at time zone 'Europe/Paris') + make_interval(days => 7 + d)
          + make_interval(secs => h * 3600)) at time zone 'Europe/Paris'
$$;

-- lundi prochain, INFO-019 : 8:00-9:30, pause de 15 min, 9:45-11:15 ; 13:00-14:00, 30 min libres, 14:30-15:30
insert into classes (formadep_id, promo_id, room_raw, room_id, starts_at, ends_at, module) values
  (961, 57, 'INFO-019', 'INFO-019', pg_temp.t(0, 8), pg_temp.t(0, 9.5), 'R1.01'),
  (962, 57, 'INFO-019', 'INFO-019', pg_temp.t(0, 9.75), pg_temp.t(0, 11.25), 'R1.02'),
  (963, 57, 'INFO-019', 'INFO-019', pg_temp.t(0, 13), pg_temp.t(0, 14), 'R1.03'),
  (964, 57, 'INFO-019', 'INFO-019', pg_temp.t(0, 14.5), pg_temp.t(0, 15.5), 'R1.04');

select is((select status from room_status(pg_temp.t(0, 9.6)) where room_id = 'INFO-019'), 'class',
  'pendant une pause de 15 min, la salle reste « en cours »');
select is((select class_module from room_status(pg_temp.t(0, 9.6)) where room_id = 'INFO-019'), 'R1.02',
  'la pause affiche le cours qui suit');
select ok(not exists (select 1 from free_rooms(pg_temp.t(0, 9.5), pg_temp.t(0, 9.75)) where room_id = 'INFO-019'),
  'free_rooms : la pause de 15 min n''est pas un créneau libre');
select is((select status from room_status(pg_temp.t(0, 14.2)) where room_id = 'INFO-019'), 'free',
  'un trou de 30 min reste libre');
select ok(exists (select 1 from free_rooms(pg_temp.t(0, 14.05), pg_temp.t(0, 14.45)) where room_id = 'INFO-019'),
  'free_rooms : le trou de 30 min est proposé');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f1","role":"authenticated"}', true);
select throws_like($$ select start_presence('INFO-019', 'open', pg_temp.t(0, 9.75), pg_temp.t(0, 9.5)) $$,
  'Cours dans cette salle%', 'pas de réservation pendant une pause entre deux cours');
select lives_ok($$ select start_presence('INFO-019', 'open', pg_temp.t(0, 19), pg_temp.t(0, 15.5)) $$,
  'départ libre : de 15:30 à 19:00 (plus de plafond de 2 h)');
select is((select ends_at from presences where room_id = 'INFO-019' and user_id = auth.uid()), pg_temp.t(0, 19),
  'la réservation va bien jusqu''à 19:00');

select * from finish();
rollback;
