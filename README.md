# SallesResa

PWA pour trouver une salle libre à l'IUT Créteil-Vitry (site de Vitry, 122 rue Paul Armangot) : emplois du temps récupérés sur Formadep360, présences « j'y vais » et signalements entre étudiants.

## Organisation

```
supabase/
  migrations/      schéma, règles d'accès (RLS), fonctions métier
  seed.sql         bâtiments et 52 salles du site de Vitry
  tests/database/  tests pgTAP des règles (supabase test db)
  config.toml      config locale (hook d'inscription, ports 553xx)
scraper/           Formadep -> Supabase (Node/TS), tests sur des pages Formadep réelles
.github/workflows/ scrape.yml (planifié), ci.yml (tests)
docs/              analyse de Formadep, plans
tools/             prototype Python d'origine
```

## Développement local

Pré-requis : Node 22, Docker Desktop, Supabase CLI.

```powershell
npm install
npm run db:start          # Supabase local (API http://127.0.0.1:55321, Studio http://127.0.0.1:55323)
npm run db:reset          # réapplique migrations + seed
npm run db:test           # tests SQL des règles
npm test                  # tests du scraper
npm run scrape -- --dry-run   # scraper sans base, affiche le JSON
```

Lancer le scraper sur la base locale (clés de `supabase status`) :

```powershell
$env:SUPABASE_URL="http://127.0.0.1:55321"; $env:SUPABASE_SERVICE_ROLE_KEY="<Secret key>"; npm run scrape
```

Variables du scraper : `SCRAPE_DEPS` (défaut `2,14,31,32`), `SCRAPE_WEEKS_AHEAD` (défaut 3), `SCRAPE_FROM` (date de référence, ex. `2026-10-05` pour rejouer une semaine passée).

## Règles métier

| Règle | Valeur (table `app_config`) |
|---|---|
| Domaines e-mail acceptés | `u-pec.fr`, `etu.u-pec.fr` |
| Annonce au plus tôt | 60 min avant |
| Validation « on y est » | dans les 15 min après le début, sinon la présence expire |
| Durée max | 120 min, prolongeable sur place |
| Signalement « occupée » | expire après 60 min |
| Contestation | 1 signalement « personne ici » annule les « ne pas déranger » en cours |
| Abus | 3 présences contestées en 30 jours = « ne pas déranger » bloqué 7 jours |

- Un cours (non annulé) reprend toujours la main : impossible de s'installer pendant un cours, et une présence est coupée au début du cours suivant.
- Mode **ouvert** : d'autres peuvent rejoindre. Mode **ne pas déranger** : impossible s'il y a déjà du monde ; personne ne peut rejoindre.
- Une seule présence active par personne. « On part » libère la salle avant l'heure prévue.

## API pour le front (supabase-js)

Lecture directe (utilisateur connecté) : `rooms`, `buildings`, `classes`, `live_presences`, `reports`, `announcements`, `profiles`.

| Fonction (`supabase.rpc`) | Rôle |
|---|---|
| `room_status({ p_at? })` | état de chaque salle : `class`, `dnd`, `occupied`, `shared`, `free` + nb de personnes, fin du cours, `free_until` |
| `free_rooms({ p_from, p_to })` | salles utilisables sur tout le créneau (+ personnes en mode ouvert) |
| `start_presence({ p_room_id, p_mode, p_ends_at, p_starts_at?, p_group_size?, p_note? })` | « j'y vais » (`open` / `dnd`) |
| `check_in({ p_presence_id })` | « on y est » |
| `leave_presence({ p_presence_id })` | « on part » (ou annulation si pas commencé) |
| `extend_presence({ p_presence_id, p_ends_at })` | prolonger sur place |
| `report_room({ p_room_id, p_kind, p_note? })` | `occupied` (gens sans l'appli) / `empty` (personne ici) |

Temps réel : tables `presences` et `reports` publiées sur `supabase_realtime`.

## Mise en production (à faire)

1. Créer le projet Supabase en région **Paris (eu-west-3)**, puis `supabase link --project-ref <ref>` et `supabase db push`, puis exécuter `supabase/seed.sql` une fois.
2. Auth : activer le hook *Before User Created* -> `public.hook_before_user_created` (Dashboard > Authentication > Hooks), ou `supabase config push`.
3. Auth : configurer un SMTP (ex. Resend), l'envoi intégré de Supabase est limité à quelques e-mails par heure.
4. GitHub : secrets `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` pour le workflow `scrape.yml`.
5. Vérifier le domaine exact des adresses étudiantes et ajuster `allowed_email_domains`.
