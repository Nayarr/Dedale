-- Réservations dans la semaine (pgTAP) : supabase test db
-- Pour ne pas dépendre du jour où le test tourne, la semaine suivante est ouverte le temps du test
-- (presence_max_weeks_ahead = 1, annulé par le rollback) et les créneaux sont pris lundi prochain et après.
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000d1', 'dave@etu.u-pec.fr', 'authenticated', 'authenticated');
insert into promos (id, department_id, name) values (59, 32, 'BUT Info 1') on conflict (id) do nothing;
update app_config set value = '1' where key = 'presence_max_weeks_ahead';

-- t(jour, heure) : lundi prochain + jour, à l'heure de Paris
create function pg_temp.t(d int, h numeric) returns timestamptz language sql stable as $$
  select (date_trunc('week', now() at time zone 'Europe/Paris') + make_interval(days => 7 + d)
          + make_interval(secs => h * 3600)) at time zone 'Europe/Paris'
$$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);

select lives_ok($$ select start_presence('INFO-002', 'dnd', pg_temp.t(0, 12), pg_temp.t(0, 10)) $$,
  'réserver un autre jour que aujourd''hui (lundi 10:00-12:00, ne pas déranger)');
select is((select checked_in_at from presences where room_id = 'INFO-002' and user_id = auth.uid()), null,
  'une réservation future est à valider sur place');
select is((select status from room_status() where room_id = 'INFO-002'), 'free',
  'une réservation future ne bloque pas la salle maintenant');
select ok(not exists (select 1 from free_rooms(pg_temp.t(0, 10.5), pg_temp.t(0, 11)) where room_id = 'INFO-002'),
  'free_rooms : salle réservée « ne pas déranger » exclue sur son créneau');
select ok(exists (select 1 from free_rooms(pg_temp.t(0, 13), pg_temp.t(0, 14)) where room_id = 'INFO-002'),
  'free_rooms : la même salle reste libre après la réservation');

select throws_like($$ select start_presence('INFO-013', 'open', pg_temp.t(0, 12), pg_temp.t(0, 11)) $$,
  'Tu as déjà une présence sur ce créneau%', 'pas deux réservations qui se chevauchent');
select lives_ok($$ select start_presence('INFO-013', 'open', pg_temp.t(0, 15), pg_temp.t(0, 14)) $$,
  'deux réservations le même jour à des heures différentes');

select lives_ok($$ select start_presence('INFO-013', 'open', pg_temp.t(1, 11), pg_temp.t(1, 10)) $$, '3e réservation');
select lives_ok($$ select start_presence('INFO-013', 'open', pg_temp.t(2, 11), pg_temp.t(2, 10)) $$, '4e réservation');
select lives_ok($$ select start_presence('INFO-013', 'open', pg_temp.t(3, 11), pg_temp.t(3, 10)) $$, '5e réservation');
select throws_like($$ select start_presence('INFO-013', 'open', pg_temp.t(4, 11), pg_temp.t(4, 10)) $$,
  'Tu as déjà 5 réservations%', 'au plus 5 réservations à venir');

select throws_like($$ select check_in((select id from presences where room_id = 'INFO-002' and user_id = auth.uid())) $$,
  'Trop tôt pour valider%', 'on ne valide pas une réservation de la semaine prochaine depuis chez soi');

-- Un cours publié après coup reprend la main
insert into classes (formadep_id, promo_id, room_raw, room_id, starts_at, ends_at, module) values
  (901, 59, 'INFO-013', 'INFO-013', pg_temp.t(0, 13.75), pg_temp.t(0, 16), 'Nouveau cours'),
  (902, 59, 'INFO-002', 'INFO-002', pg_temp.t(0, 11), pg_temp.t(0, 12.5), 'Autre cours');
select is((select end_reason from presences where room_id = 'INFO-013' and starts_at = pg_temp.t(0, 14)), 'cancelled',
  'réservation pendant un nouveau cours : annulée');
select is((select ends_at from presences where room_id = 'INFO-002' and user_id = auth.uid()), pg_temp.t(0, 11),
  'réservation qui déborde sur un nouveau cours : raccourcie à son début');

update app_config set value = '0' where key = 'presence_max_weeks_ahead';
select throws_like($$ select start_presence('INFO-002', 'open', pg_temp.t(4, 15), pg_temp.t(4, 14)) $$,
  'On ne peut réserver que jusqu''à dimanche%', 'semaine suivante fermée par défaut');

select * from finish();
rollback;
