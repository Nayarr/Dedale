-- Heures d'ouverture de l'IUT (pgTAP) : supabase test db
-- Créneaux pris lundi prochain (semaine suivante ouverte le temps du test, annulé par le rollback).
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000e1', 'erin@etu.u-pec.fr', 'authenticated', 'authenticated');
update app_config set value = '1' where key = 'presence_max_weeks_ahead';

-- t(jour, heure) : lundi prochain + jour, à l'heure de Paris
create function pg_temp.t(d int, h numeric) returns timestamptz language sql stable as $$
  select (date_trunc('week', now() at time zone 'Europe/Paris') + make_interval(days => 7 + d)
          + make_interval(secs => h * 3600)) at time zone 'Europe/Paris'
$$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e1","role":"authenticated"}', true);

select throws_like($$ select start_presence('INFO-002', 'open', pg_temp.t(0, 9), pg_temp.t(0, 7.5)) $$,
  'L''IUT ouvre à 08:00%', 'pas d''arrivée avant l''ouverture');
select throws_like($$ select start_presence('INFO-002', 'open', pg_temp.t(0, 20.5), pg_temp.t(0, 19.5)) $$,
  'L''IUT ferme à 19:30%', 'pas d''arrivée à partir de la fermeture');
select lives_ok($$ select start_presence('INFO-002', 'open', pg_temp.t(0, 10), pg_temp.t(0, 8)) $$,
  'arrivée pile à l''ouverture');
select lives_ok($$ select start_presence('INFO-002', 'open', pg_temp.t(0, 20), pg_temp.t(0, 18.5)) $$,
  'départ après la fermeture accepté…');
select is((select ends_at from presences where user_id = auth.uid() and starts_at = pg_temp.t(0, 18.5)), pg_temp.t(0, 19.5),
  '… et ramené à 19:30');

select * from finish();
rollback;
