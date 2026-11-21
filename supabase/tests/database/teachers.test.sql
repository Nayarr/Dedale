-- Recherche de profs (pgTAP) : supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

-- Jeudi 26/11/2026, 10:42 à Paris (UTC+1)
insert into promos (id, department_id, name) values
  (9001, 32, 'BUT Info 1'), (9002, 32, 'BUT Info 2'), (9003, 14, 'BUT R&T 1'), (9004, 31, 'BUT GEA 2')
on conflict (id) do nothing;

insert into classes (formadep_id, promo_id, room_raw, room_id, starts_at, ends_at, module, teacher, cancelled) values
  -- MARTIN : en cours en INFO-016 jusqu'à 12:45 (même séance pour deux promos), puis 14:00 en INFO-018
  (1, 9001, 'INFO-016', 'INFO-016', '2026-11-26 09:45+01', '2026-11-26 12:45+01', 'R1.01 Dev', 'MARTIN', false),
  (1, 9002, 'INFO-016', 'INFO-016', '2026-11-26 09:45+01', '2026-11-26 12:45+01', 'R1.01 Dev', 'MARTIN', false),
  (2, 9001, 'INFO-018', 'INFO-018', '2026-11-26 14:00+01', '2026-11-26 15:30+01', 'SAE 1.01', 'MARTIN', false),
  -- DUBOIS : cours fini à 10:30, prochain à 14:00 ; un cours annulé à 11:00 ne compte pas
  (3, 9003, 'RT-108', 'RT-108', '2026-11-26 08:00+01', '2026-11-26 10:30+01', 'R108 SystExp', 'DUBOIS,MARTINEZ', false),
  (4, 9003, 'RT-012', 'RT-012', '2026-11-26 14:00+01', '2026-11-26 17:00+01', 'R304 Annu', 'DUBOIS', false),
  (5, 9003, 'RT-012', 'RT-012', '2026-11-26 11:00+01', '2026-11-26 12:00+01', 'Annulé', 'DUBOIS', true),
  -- LEROY : rien aujourd'hui, prochain cours lundi 30/11 à 08:00, salle GEA non reconnue
  (6, 9004, '02', null, '2026-11-30 08:00+01', '2026-11-30 10:00+01', 'R3.04 Fiscalité', 'Leroy', false),
  (9, 9003, '(Pas de salle)', null, '2026-11-26 17:00+01', '2026-11-26 18:00+01', 'R501 Wifi', 'DUBOIS', false),
  -- pas des profs
  (7, 9001, 'INFO-002', 'INFO-002', '2026-11-26 10:00+01', '2026-11-26 12:00+01', 'SAE', 'Autonomie FI1A', false),
  (8, 9001, 'INFO-002', 'INFO-002', '2026-11-26 13:00+01', '2026-11-26 14:00+01', 'X', 'ABSENCE', false);

select is((select count(*) from class_teachers ct join classes c on c.id = ct.class_id where c.promo_id = 9003 and c.formadep_id = 3),
  2::bigint, 'class_teachers : « DUBOIS,MARTINEZ » donne deux profs');
select ok(not exists (select 1 from class_teachers where teacher in ('AUTONOMIE FI1A', 'ABSENCE')),
  'class_teachers : « Autonomie … » et « ABSENCE » ne sont pas des profs');

create temp table st as select * from teacher_status('mar', null, '2026-11-26 10:42+01');
select is((select array_agg(name order by name) from st), array['MARTIN', 'MARTINEZ'], 'recherche « mar » : MARTIN et MARTINEZ');
select is((select status from st where name = 'MARTIN'), 'class', 'MARTIN est en cours');
select is((select room_label from st where name = 'MARTIN'), 'INFO-016', 'MARTIN : salle actuelle');
select is((select ends_at from st where name = 'MARTIN'), '2026-11-26 12:45+01'::timestamptz, 'MARTIN : fin du cours');
select is((select free_until from st where name = 'MARTIN'), '2026-11-26 14:00+01'::timestamptz, 'MARTIN : sans cours jusqu''à 14:00');
select is((select next_room_label from st where name = 'MARTIN'), 'INFO-018', 'MARTIN : prochain cours en INFO-018');
select is((select week_classes from st where name = 'MARTIN'), 2, 'MARTIN : séance commune à deux promos comptée une fois');

create temp table st2 as select * from teacher_status('dub', null, '2026-11-26 10:42+01');
select is((select status from st2), 'free', 'DUBOIS a cours aujourd''hui mais pas maintenant');
select is((select last_room_label from st2), 'RT-108', 'DUBOIS : dernier cours en RT-108');
select is((select free_until from st2), '2026-11-26 14:00+01'::timestamptz, 'DUBOIS : le cours annulé de 11:00 est ignoré');

create temp table st3 as select * from teacher_status(null, array['leroy'], '2026-11-26 10:42+01');
select is((select status from st3), 'off', 'LEROY (profs suivis, casse ignorée) : pas de cours aujourd''hui');
select is((select next_starts_at from st3), '2026-11-30 08:00+01'::timestamptz, 'LEROY : prochain cours lundi 08:00');
select is((select next_room_label from st3), '02', 'LEROY : salle brute quand elle n''est pas reconnue');

select is((select room_label from teacher_classes('dubois', '2026-11-26 16:59+01', '2026-11-26 18:00+01') where module = 'R501 Wifi'), null,
  'teacher_classes : « (Pas de salle) » n''est pas une salle');

select ok(not has_function_privilege('anon', 'public.teacher_status(text, text[], timestamptz)', 'execute'),
  'teacher_status : réservé aux connectés');

select * from finish();
rollback;
