-- Bouton « Actualiser » : au plus une demande par promo et par semaine toutes les 5 minutes (pgTAP)
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into departments (id, name) values (32, 'Informatique') on conflict (id) do nothing;
insert into promos (id, department_id, name) values (9071, 32, 'BUT Info 1 (test actualisation)') on conflict (id) do nothing;

select ok(public.claim_refresh(9071, '2030-01-07', null), 'première demande acceptée');
select ok(not public.claim_refresh(9071, '2030-01-07', null), 'deuxième demande dans les 5 minutes : refusée');
select ok(public.claim_refresh(9071, '2030-01-14', null), 'autre semaine : acceptée');

update refresh_requests set requested_at = now() - interval '6 minutes' where promo_id = 9071 and week_start = '2030-01-07';
select ok(public.claim_refresh(9071, '2030-01-07', null), 'après 5 minutes : de nouveau acceptée');

select ok(not has_function_privilege('authenticated', 'public.claim_refresh(int, date, uuid)', 'execute'),
  'un étudiant ne peut pas réserver une actualisation sans passer par la fonction refresh-week');

select * from finish();
rollback;
