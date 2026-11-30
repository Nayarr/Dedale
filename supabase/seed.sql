-- Données de départ : site de Vitry de l'IUT Créteil-Vitry (122 rue Paul Armangot).
-- Salles relevées dans Formadep sur les semaines 38 à 43 (2026), départements 2, 14, 31 et 32.
-- Étage déduit du numéro (0xx = rez-de-chaussée, 1xx = 1er) : à vérifier avec les vrais plans.

insert into public.buildings (id, name) values
  ('INFO',   'Informatique'),
  ('RT',     'Réseaux et Télécommunications'),
  ('CHIMIE', 'Chimie'),
  ('GEA',    'GEA')
on conflict (id) do update set name = excluded.name;

insert into public.departments (id, name) values
  (2,  'Chimie'),
  (14, 'Réseaux et Télécommunications'),
  (31, 'GEA'),
  (32, 'Informatique')
on conflict (id) do update set name = excluded.name;

insert into public.rooms (id, building_id, floor, label, kind, bookable) values
  -- Informatique
  ('INFO-002', 'INFO', 0, null, null, true),
  ('INFO-013', 'INFO', 0, null, null, true),
  ('INFO-016', 'INFO', 0, null, null, true),
  ('INFO-017', 'INFO', 0, null, null, true),
  ('INFO-018', 'INFO', 0, null, null, true),
  ('INFO-019', 'INFO', 0, null, null, true),
  ('INFO-112', 'INFO', 1, null, null, true),
  -- Réseaux et Télécommunications (RT-012 et RT-115 sont aussi utilisées par l'Info)
  ('RT-001',    'RT', 0, null, null, true),
  -- 006 et 006 bis : une salle à cloison mobile, réservable seulement en entier (voir plus bas)
  ('RT-006-006BIS', 'RT', 0, '006 / 006 bis', null, true),
  ('RT-006',    'RT', 0, null, null, false),
  ('RT-006BIS', 'RT', 0, null, null, false),
  ('RT-007',    'RT', 0, null, null, true),
  ('RT-012',    'RT', 0, null, null, true),
  ('RT-102',    'RT', 1, null, null, true),
  ('RT-105',    'RT', 1, null, null, true),
  ('RT-106',    'RT', 1, null, null, true),
  ('RT-107',    'RT', 1, null, null, true),
  ('RT-108',    'RT', 1, null, null, true),
  ('RT-109',    'RT', 1, null, null, true),
  ('RT-110',    'RT', 1, null, null, true),
  ('RT-111',    'RT', 1, null, null, true),
  ('RT-115',    'RT', 1, null, null, true),
  ('RT-116',    'RT', 1, null, null, true),
  ('AMPHI-RT',  'RT', null, 'Amphi RT', 'amphi', true),
  -- Chimie (aussi utilisée par la GEA : CH-031, CH-034, CH-035, CH-040, CH-127)
  ('CH-022', 'CHIMIE', 0, null, 'info', true),
  ('CH-025', 'CHIMIE', 0, 'TP métrologie', 'tp', false),
  ('CH-030', 'CHIMIE', 0, null, null, true),
  ('CH-031', 'CHIMIE', 0, null, null, true),
  ('CH-032', 'CHIMIE', 0, null, null, true),
  ('CH-033', 'CHIMIE', 0, null, null, true),
  ('CH-034', 'CHIMIE', 0, null, null, true),
  ('CH-035', 'CHIMIE', 0, null, null, true),
  ('CH-040', 'CHIMIE', 0, null, null, true),
  ('CH-042', 'CHIMIE', 0, 'CH-042/043', null, true),
  ('CH-050', 'CHIMIE', 0, 'Hall', null, false),
  ('CH-101', 'CHIMIE', 1, 'TP formulation', 'tp', false),
  ('CH-104', 'CHIMIE', 1, 'TP chimie organique', 'tp', false),
  ('CH-109', 'CHIMIE', 1, 'TP chimie organique', 'tp', false),
  ('CH-114', 'CHIMIE', 1, null, null, true),
  ('CH-121', 'CHIMIE', 1, 'TP chimie minérale', 'tp', false),
  ('CH-122', 'CHIMIE', 1, 'TP analyse (122-124-126)', 'tp', false),
  ('CH-127', 'CHIMIE', 1, null, null, true),
  ('CH-129', 'CHIMIE', 1, 'TP chimie minérale', 'tp', false),
  ('CH-132', 'CHIMIE', 1, null, 'info', true),
  ('AMPHI-CHIMIE', 'CHIMIE', null, 'Amphi Chimie', 'amphi', true),
  -- GEA (étage inconnu)
  ('GEA-01', 'GEA', null, null, null, true),
  ('GEA-02', 'GEA', null, null, null, true),
  ('GEA-03', 'GEA', null, null, null, true),
  ('GEA-04', 'GEA', null, null, null, true),
  ('GEA-05', 'GEA', null, null, null, true),
  ('GEA-06', 'GEA', null, null, null, true),
  ('GEA-07', 'GEA', null, null, null, true),
  ('GEA-08', 'GEA', null, null, null, true)
on conflict (id) do nothing;

-- Noms bruts Formadep dont la normalisation ne suffit pas
insert into public.room_aliases (alias, room_id) values
  ('RT-006_006BIS', 'RT-006-006BIS')
on conflict (alias) do update set room_id = excluded.room_id;

-- Salles à cloison mobile : on réserve la salle entière, on retrouve un prof dans la partie exacte
update public.rooms set part_of = 'RT-006-006BIS', bookable = false where id in ('RT-006', 'RT-006BIS');
