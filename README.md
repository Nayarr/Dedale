# Dédale

PWA pour trouver une salle libre à l'IUT Créteil-Vitry (site de Vitry, 122 rue Paul Armangot) : emplois du temps récupérés sur Formadep360, présences « j'y vais » et signalements entre étudiants.

## Organisation

```
supabase/
  migrations/      schéma, règles d'accès (RLS), fonctions métier
  seed.sql         bâtiments et 52 salles du site de Vitry
  tests/database/  tests pgTAP des règles (supabase test db)
  config.toml      config locale (hook d'inscription, ports 553xx)
scraper/           Formadep -> Supabase (Node/TS), tests sur des pages Formadep réelles
web/               appli React (PWA installable) : mobile + vue PC
.github/workflows/ scrape.yml (planifié), ci.yml (tests)
docs/              analyse de Formadep, plans
tools/             prototype Python d'origine, scripts de prod et de Docker
docker/            images de l'appli (Caddy) et du scraper, lancées par compose.yaml
```

## Développement local

Pré-requis : Node 22, Docker Desktop, Supabase CLI.

```powershell
npm install
npm run db:start          # Supabase local (API http://127.0.0.1:55321, Studio http://127.0.0.1:55323)
npm run db:reset          # réapplique migrations + seed
npm run db:test           # tests SQL des règles (pgTAP)
npm run test:unit         # tests du scraper (pages Formadep réelles)
npm run test:e2e          # tests E2E de l'API comme le front : comptes, RLS, RPC, temps réel
npm run health            # health check (local : lit `supabase status`)
npm run scrape -- --dry-run   # scraper sans base, affiche le JSON
npm run dev               # appli sur http://localhost:5180
npm run test:web          # tests de la logique d'affichage (heures de Paris, planning, listes)
```

L'appli lit `web/.env.local` (non versionné) : copier `web/.env.example` et y mettre `API_URL` et `ANON_KEY` de `supabase status`.
En local, les e-mails de connexion (code à 6 chiffres) arrivent dans Mailpit : http://127.0.0.1:55324.

Les tests E2E créent leurs propres comptes `e2e-…@etu.u-pec.fr` et une promo de test, puis suppriment tout.
Après un `npm run db:reset`, redémarrer la pile (`supabase stop` puis `supabase start`) si le temps réel ne répond plus.

Lancer le scraper sur la base locale (clés de `supabase status`) :

```powershell
$env:SUPABASE_URL="http://127.0.0.1:55321"; $env:SUPABASE_SERVICE_ROLE_KEY="<Secret key>"; npm run scrape
```

Variables du scraper : `SCRAPE_DEPS` (défaut `2,14,31,32`), `SCRAPE_WEEKS_AHEAD` (défaut 3), `SCRAPE_FROM` (date de référence, ex. `2026-10-05` pour rejouer une semaine passée).

### En conteneurs, comme en production

`npm run dev` sert l'appli par Vite, sans service worker. Pour tester la version de production sur le PC (build figé, PWA active, repli SPA, en-têtes de cache), l'appli tourne dans Docker, servie en statique par Caddy, branchée sur le Supabase local :

```powershell
npm run db:start          # Supabase local d'abord
npm run docker:up         # construit et lance l'appli sur http://localhost:8080
npm run docker:scrape     # scraper en conteneur sur la base locale
npm run docker:logs       # journaux de Caddy
npm run docker:down       # arrête les conteneurs
```

Les scripts lisent les clés dans `supabase status` (pas de `.env` à remplir). `docker:scrape` reprend `SCRAPE_DEPS`, `SCRAPE_WEEKS_AHEAD` et `SCRAPE_FROM` s'ils sont définis dans le terminal.
Après une modification du code, relancer `npm run docker:up` (le build est refait). Fichiers : `compose.yaml`, `docker/` (Dockerfiles et `Caddyfile`), `tools/docker.mjs`.

### Sur le PC, branché sur le Supabase hébergé

Mêmes conteneurs, mais l'appli parle au vrai projet (vrais comptes, vrais mails), avec les clés de `.env.prod` :

```powershell
npm run docker:up:hosted  # appli sur http://localhost:8080, Supabase hébergé (pas besoin de db:start)
npm run dev:hosted        # ou en dev (Vite, http://localhost:5180), clés de web/.env.production.local
npm run docker:down       # arrête
```

Le scraper vers l'hébergé se lance avec `npm run prod:scrape`. Les mails de connexion demandent un SMTP : voir [docs/mails.md](docs/mails.md).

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
| `teacher_status({ p_query?, p_names?, p_at? })` | profs dont le nom contient `p_query` (ou liste `p_names`) : `class` (en cours, salle, fin), `free` (sans cours jusqu'à `free_until`, dernier et prochain cours), `off` (pas de cours aujourd'hui, prochain cours) |
| `teacher_classes({ p_name, p_from, p_to })` | séances d'un prof sur une période, sans doublons entre groupes |

Les profs viennent de `classes.teacher` (vue `class_teachers` : un nom par ligne, sans « Autonomie … », « ABSENCE »…). C'est l'emploi du temps, pas une position.

Temps réel : tables `presences` et `reports` publiées sur `supabase_realtime`.

## Health check

`npm run health` vérifie que l'API répond et renvoie les données dont l'appli a besoin :

| Vérification | Erreur si | Avertissement si |
|---|---|---|
| auth / rest | pas de HTTP 200 | réponse > 3 s |
| RLS visiteur | un visiteur non connecté lit des salles | |
| salles | moins de 40 salles actives | |
| scraping | aucun scraping réussi depuis 50 h | dernier scraping en erreur |
| cours à venir | aucun cours cette semaine et la suivante (si `HEALTH_SCHOOL_PERIOD=true`) | idem hors période de cours, ou un département vide |
| salles reconnues | | moins de 70 % des séances reliées à une salle connue |
| salles inconnues | | nouvelle salle vue dans Formadep, absente du catalogue |

Le workflow `health.yml` le lance chaque matin de semaine et échoue (notification GitHub) en cas d'erreur.

## Appli (web/)

React + Vite, installable sur iPhone/Android (manifest + service worker) et utilisable sur PC (≥ 1024 px : filtres · liste · détail).

| Écran | Route |
|---|---|
| Connexion, code, pseudo | (non connecté) |
| Salles libres, créneau, aucune salle, présence à valider, hors ligne | `/` |
| Fiche salle (libre, partagée, ne pas déranger, cours), J'y vais, signaler | `/salle/:id` |
| Ma présence, prolonger, on part | `/presence` |
| Profs : recherche, profs suivis, fiche (en cours, entre deux cours, pas de cours aujourd'hui) | `/profs`, `/profs/:nom` |
| Moi, réglages | `/moi` |
| Carte | `/carte` (en attente des plans d'étage) |

Hors ligne, la dernière liste reçue reste affichée avec son heure. Les rappels (valider sa présence, cours dans 10 min, salle libérée) sont des notifications locales : elles partent tant que l'appli est ouverte ou en arrière-plan récent.

## Mise en production

Les valeurs viennent du Dashboard Supabase > Project Settings. Trois endroits :

| Où | Variables | Pour |
|---|---|---|
| `.env.prod` (copie de `.env.prod.example`, non versionné) | `SUPABASE_PROJECT_REF`, `SUPABASE_DB_PASSWORD`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | scripts `npm run prod:*` lancés depuis ton PC |
| `web/.env.production.local` (copie de `web/.env.production.example`) ou l'hébergeur du front | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (clé publique uniquement) | build de l'appli |
| GitHub > Settings > Secrets and variables > Actions | secrets `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` ; variables `SCHEDULED_JOBS=true`, `HEALTH_SCHOOL_PERIOD` | scraping et health check planifiés |

1. Créer le projet (région européenne : Paris eu-west-3 ou Irlande eu-west-1), remplir `.env.prod`.
2. `npm run prod:seed` (migrations + bâtiments et salles). Ensuite, à chaque nouvelle migration : `npm run prod:push`.
   Avec `SUPABASE_DB_POOLER_HOST` rempli (bouton « Connect » du Dashboard > Session pooler), ces scripts passent par l'URL de la base : pas besoin de `supabase login` ni de `prod:link`, même si le CLI est connecté à un autre compte. Sans lui : `npm run prod:link` d'abord.
   Les projets récents n'ouvrent plus d'office les tables aux rôles de l'API : la migration `20261129000000_api_grants.sql` accorde ces droits explicitement (la RLS reste la barrière).
3. Auth : activer le hook *Before User Created* -> `public.hook_before_user_created` (Authentication > Hooks).
4. Mails : SMTP Resend, modèles « Confirm signup » et « Magic Link » avec le code `{{ .Token }}` (fichier `supabase/templates/code.html`), limite d'envoi. Pas à pas : [docs/mails.md](docs/mails.md).
5. `npm run prod:scrape` pour une première récupération des emplois du temps, puis `npm run prod:health`.
6. Héberger `web/dist` (build statique, ex. Vercel ou Netlify) avec `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`, et ajouter son URL dans Authentication > URL Configuration.
7. GitHub : secrets et variables ci-dessus pour activer le scraping et le health check planifiés.
8. Vérifier le domaine exact des adresses étudiantes et ajuster `allowed_email_domains`.
