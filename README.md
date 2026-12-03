<div align="center">

<img src="web/public/icon-192.png" alt="" width="96" />

# Dédale

**Trouve une salle libre à l'IUT Créteil-Vitry, en deux secondes.**

Les emplois du temps de Formadep360, croisés avec ce que les étudiants annoncent
(« j'y vais », « salle occupée ») : on voit d'un coup d'œil où travailler, et pour combien de temps.

![React](https://img.shields.io/badge/React_19-20232a?logo=react&logoColor=61dafb)
![Vite](https://img.shields.io/badge/Vite-646cff?logo=vite&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3ecf8e?logo=supabase&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-installable-5a0fc8?logo=pwa&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ed?logo=docker&logoColor=white)

</div>

> Site de Vitry (122 rue Paul Armangot) : bâtiments **Info**, **R&T**, **Chimie** et **GEA**, 52 salles.
> Connexion réservée aux adresses UPEC (`u-pec.fr`, `etu.u-pec.fr`), par code à 6 chiffres, sans mot de passe.

---

## Aperçu

<table>
  <tr>
    <td align="center"><img src="docs/screens/connexion.png" alt="Écran de connexion" width="230" /></td>
    <td align="center"><img src="docs/screens/accueil.png" alt="Salles libres" width="230" /></td>
    <td align="center"><img src="docs/screens/salle.png" alt="Fiche d'une salle" width="230" /></td>
    <td align="center"><img src="docs/screens/moi.png" alt="Profil et réglages" width="230" /></td>
  </tr>
  <tr>
    <td align="center"><sub>Connexion par code</sub></td>
    <td align="center"><sub>Salles libres maintenant</sub></td>
    <td align="center"><sub>Fiche salle et « J'y vais »</sub></td>
    <td align="center"><sub>Moi et réglages</sub></td>
  </tr>
</table>

<p align="center">
  <img src="docs/screens/pc.png" alt="Vue PC : filtres, liste des salles et détail" width="900" />
  <br /><sub>Sur PC (≥ 1024 px) : filtres · liste · détail de la salle sur un seul écran</sub>
</p>

---

## Sommaire

- [Fonctionnalités](#fonctionnalités)
- [Architecture](#architecture)
- [Lancer le projet](#lancer-le-projet)
- [Développement au quotidien](#développement-au-quotidien)
- [Règles métier](#règles-métier)
- [API pour le front](#api-pour-le-front)
- [Health check](#health-check)
- [Mise en production](#mise-en-production)
- [Structure du dépôt](#structure-du-dépôt)
- [Dépannage](#dépannage)

---

## Fonctionnalités

### Salles libres, maintenant ou plus tard

L'accueil donne le nombre de salles libres et leur liste, sur le créneau choisi
(maintenant, ou un jour et une heure à venir) et pour une durée (30 min à 3 h).
Filtres par bâtiment et par étage. Chaque salle dit jusqu'à quand elle reste libre.

### Fiche salle

Le planning du jour, cours par cours, avec les trous entre deux séances (une
pause de 15 min ou moins entre deux cours n'est pas un trou : la salle reste
occupée). On y annonce sa venue en deux modes :

- **Ouvert à tous** : d'autres peuvent rejoindre ;
- **Ne pas déranger** : la salle apparaît prise, personne ne peut rejoindre.

Si des gens sans l'appli occupent la salle, on la **signale** ; si une salle
« ne pas déranger » est en fait vide, on le dit aussi, et l'annonce tombe.

### Présence

« J'y vais » → « On y est » (dans les 15 min) → « On part ». On choisit le jour,
l'heure d'arrivée et l'heure de départ (jusqu'au prochain cours, au plus tard
20:00) ; l'erreur s'affiche avant de valider. Prolongeable sur place, coupée
automatiquement au début du cours suivant. Rappels par
notification locale : valider sa présence, cours dans 10 min, salle libérée.

On peut aussi **réserver un créneau plus tard dans la semaine** (« Réserver un
créneau cette semaine » sur la fiche d'une salle) : un rendez-vous vendredi se
réserve dès le lundi. Les réservations à venir s'affichent sur l'accueil, avec
« Annuler ». Le jour J, la règle reste la même : « On y est » dans les 15 min.

### Profs

Recherche d'un prof dans les emplois du temps : en cours (où, jusqu'à quand),
entre deux cours, ou sans cours aujourd'hui. Des flèches parcourent son emploi
du temps jour par jour (week-end sauté, limité aux semaines récupérées). On peut
suivre ses profs pour les retrouver d'un geste. C'est l'emploi du temps, jamais
une position.

### Emploi du temps

À la première connexion, on indique son BUT, sa promo et son groupe (groupe de
TD, demi-groupe de TP) ; c'est enregistré sur le compte et se change dans Moi.
L'onglet **EDT** montre ensuite sa semaine : chaque cours avec sa salle, son
bâtiment, son prof, les pauses et les trous. Sur PC, la semaine est en grille.
On peut aussi regarder l'emploi du temps de n'importe quel autre groupe.

Les groupes ne sont pas une donnée à part dans Formadep : ils sont au début de
l'intitulé de chaque séance (`FI1A-FI1A2-R1.05-SQL` = groupe FI1A, demi-groupe
FI1A2 ; `FA3A` = alternance, 3e année, groupe A). Voir `web/src/lib/edt.ts`.

**Notifications de changement.** Dans Moi, « Me prévenir si un cours change »
abonne l'appareil (Web Push, même appli fermée ; sur iPhone, appli installée sur
l'écran d'accueil). À chaque récupération, `ingest_week` compare la semaine avant /
après (même id de séance Formadep) et note dans `class_changes` les séances à venir
qui changent de salle, d'horaire, sont annulées, retirées ou ajoutées. Le scraper
envoie ensuite une notification aux étudiants du groupe concerné (une seule par
appareil s'il y a plusieurs changements). Première récupération d'une semaine ou
page vide : rien n'est signalé, pour éviter les rafales.

**Actualiser.** Le bouton ⟳ à côté de la semaine relance la récupération de
cette seule semaine sur Formadep : la fonction `refresh-week` (Supabase Edge
Function) lance le workflow *Scrape Formadep* pour la promo et la semaine, et
l'appli recharge la semaine dès qu'elle est à jour (environ une minute). Au plus
une actualisation par promo et par semaine toutes les 5 minutes, quel que soit le
nombre d'étudiants qui appuient.

### Carte

Plans réels du bâtiment Info / R&T (RDC, 1er, 2e), en 2D ou en 3D isométrique :
chaque salle colorée selon son état, entrées, escaliers, ascenseur. En 3D, le
bâtiment s'ouvre étage par étage et se fait pivoter. Chimie et GEA : « plan à
venir ».

### Compte

Connexion par code à 6 chiffres envoyé sur l'adresse UPEC, sans mot de passe ;
la session reste ouverte. Le nom affiché est **« Prénom N. »**, tiré de
l'adresse (`prenom.nom@…`) et non modifiable : personne ne peut se cacher
derrière un pseudo.

### Temps réel et hors ligne

Les présences et signalements arrivent en direct (Supabase Realtime). Sans
réseau, la dernière liste reçue reste affichée avec son heure. L'appli
s'installe sur iPhone et Android comme une appli native (PWA).

---

## Architecture

```
┌────────────────────────────────────────────────────────────────────┐
│  web/   React 19 · TypeScript · Vite · PWA             :5180 (dev)  │
│         mobile + vue PC, servie en statique par Caddy  :8080 (prod) │
└───────────────────────────────┬────────────────────────────────────┘
                                │ supabase-js (REST, RPC, Realtime)
┌───────────────────────────────▼────────────────────────────────────┐
│  Supabase   Postgres · Auth (code par e-mail) · Realtime   :55321   │
│  RLS sur chaque table, règles métier en fonctions SQL (RPC)         │
└───────────────────────────────▲────────────────────────────────────┘
                                │ service role
┌───────────────────────────────┴────────────────────────────────────┐
│  scraper/   Node · TypeScript      Formadep360 → table classes      │
│  GitHub Actions : semaine en cours toutes les heures (7h-19h),      │
│  3 semaines 3 fois par jour en semaine + dimanche soir              │
└────────────────────────────────────────────────────────────────────┘
```

### Choix structurants

| Décision | Raison |
|---|---|
| Pas de backend maison : tout passe par Supabase | Les règles (créneaux, modes, contestations) vivent en SQL, protégées par la RLS : le front ne peut pas les contourner. |
| Connexion par code à 6 chiffres | Pas de mot de passe à retenir ; le domaine UPEC est vérifié par un hook à l'inscription. |
| Un cours reprend toujours la main | L'emploi du temps officiel prime sur les annonces des étudiants. |
| Scraper séparé, planifié | Formadep est lent et à états (session, postback) : on le lit en tâche de fond, l'appli ne l'interroge jamais. |

---

## Lancer le projet

### Prérequis

- [Node 22](https://nodejs.org/)
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (pour Supabase en local)
- [Supabase CLI](https://supabase.com/docs/guides/cli)

### En 5 commandes

```powershell
git clone https://github.com/Nayarr/Dedale.git
cd Dedale
npm install
npm run db:start          # Supabase local + migrations + seed (bâtiments et salles)
```

Copier `web/.env.example` en `web/.env.local` et y coller la clé **Publishable**
affichée par `supabase status` :

```powershell
Copy-Item web/.env.example web/.env.local
supabase status           # copier « Publishable » dans VITE_SUPABASE_ANON_KEY
```

Récupérer les emplois du temps dans la base locale (clé **Secret** de `supabase status`) :

```powershell
$env:SUPABASE_URL="http://127.0.0.1:55321"; $env:SUPABASE_SERVICE_ROLE_KEY="<Secret key>"; npm run scrape
```

Puis lancer l'appli :

```powershell
npm run dev               # http://localhost:5180
```

Se connecter avec n'importe quelle adresse `…@etu.u-pec.fr` : en local, le code
arrive dans **Mailpit**, sur http://127.0.0.1:55324.

### Accès en local

| Service | URL |
|---|---|
| Application | http://localhost:5180 |
| API Supabase | http://127.0.0.1:55321 |
| Studio (base de données) | http://127.0.0.1:55323 |
| Mailpit (mails de connexion) | http://127.0.0.1:55324 |

### En conteneurs, comme en production

`npm run dev` sert l'appli par Vite, sans service worker. Pour tester la version
de production (build figé, PWA active, repli SPA, en-têtes de cache), l'appli
tourne dans Docker, servie par Caddy, branchée sur le Supabase local :

```powershell
npm run db:start          # Supabase local d'abord
npm run docker:up         # construit et lance l'appli sur http://localhost:8080
npm run docker:scrape     # scraper en conteneur sur la base locale
npm run docker:logs       # journaux de Caddy
npm run docker:down       # arrête les conteneurs
```

Les scripts lisent les clés dans `supabase status` : pas de `.env` à remplir.
Après une modification du code, relancer `npm run docker:up` (le build est refait).

### Branché sur le Supabase hébergé

Mêmes conteneurs, mais l'appli parle au vrai projet (vrais comptes, vrais mails),
avec les clés de `.env.prod` :

```powershell
npm run docker:up:hosted  # http://localhost:8080, pas besoin de db:start
npm run dev:hosted        # ou en dev (Vite, http://localhost:5180), clés de web/.env.production.local
```

Les mails de connexion demandent un SMTP : voir [docs/mails.md](docs/mails.md).

---

## Développement au quotidien

```powershell
npm run db:reset          # réapplique migrations + seed
npm run db:test           # tests SQL des règles (pgTAP)
npm run test:unit         # tests du scraper (pages Formadep réelles)
npm run test:e2e          # tests E2E de l'API comme le front : comptes, RLS, RPC, temps réel
npm run test:web          # logique d'affichage (heures de Paris, planning, listes)
npm run typecheck         # TypeScript sur les trois paquets
npm run health            # health check de la base locale
npm run scrape -- --dry-run   # scraper sans base, affiche le JSON
```

Les tests E2E créent leurs propres comptes `alice.e2e…@etu.u-pec.fr` (nom
affiché « Alice E. ») et une promo de test, puis suppriment tout.

### Variables du scraper

| Variable | Défaut | Rôle |
|---|---|---|
| `SCRAPE_DEPS` | `2,14,31,32` | Départements Formadep à lire |
| `SCRAPE_WEEKS_AHEAD` | `3` | Nombre de semaines à venir |
| `SCRAPE_FROM` | aujourd'hui | Date de référence, ex. `2026-10-05` pour rejouer une semaine passée |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | aucune | Clés des notifications push (`npx web-push generate-vapid-keys`). Sans elles, pas d'envoi |
| `VAPID_SUBJECT` | aucune | Contact de l'expéditeur des notifications, `mailto:…` |

`npm run docker:scrape` les reprend si elles sont définies dans le terminal.

---

## Règles métier

| Règle | Valeur (table `app_config`) |
|---|---|
| Domaines e-mail acceptés | `u-pec.fr`, `etu.u-pec.fr` |
| Réservation à l'avance | jusqu'au dimanche de la semaine en cours (`presence_max_weeks_ahead` = 0 ; 1 ouvre aussi la semaine suivante) |
| Réservations à venir | 5 au plus par personne (`presence_max_upcoming`) |
| Validation « on y est » | dans les 15 min après le début, sinon la présence expire (possible dès 10 min avant) |
| Durée | heure de départ libre, jusqu'au prochain cours (au plus tard 20:00) ; prolongeable sur place (`presence_max_duration_min` = 720) |
| Pause entre deux cours | 15 min ou moins : la salle reste occupée (`class_break_max_min`) |
| Signalement « occupée » | expire après 60 min |
| Contestation | 1 signalement « personne ici » annule les « ne pas déranger » en cours |
| Abus | 3 présences contestées en 30 jours = « ne pas déranger » bloqué 7 jours |
| Nom affiché | « Prénom N. » calculé depuis l'e-mail, non modifiable |

- Un cours (non annulé) reprend toujours la main : impossible de s'installer pendant un cours, et une présence est coupée au début du cours suivant.
- Mode **ouvert** : d'autres peuvent rejoindre. Mode **ne pas déranger** : impossible s'il y a déjà du monde ; personne ne peut rejoindre.
- Plusieurs réservations par personne, mais jamais deux en même temps. « On part » libère la salle avant l'heure prévue ; sur une réservation à venir, c'est « Annuler ».
- Une réservation occupe tout son créneau tant que le délai de validation n'est pas dépassé : personne ne peut s'installer en « ne pas déranger » par-dessus.
- Un cours publié après coup dans Formadep reprend la main : la réservation est annulée s'il commence avant elle, raccourcie s'il commence pendant.

---

## API pour le front

Lecture directe (utilisateur connecté) : `rooms`, `buildings`, `classes`,
`departments`, `promos`, `live_presences`, `reports`, `announcements`, `profiles`.

Écriture directe : seulement sa propre formation dans `profiles`
(`promo_id`, `group_td`, `group_tp`). Le nom (`display_name`) est calculé par
la base à l'inscription et n'est modifiable par personne.

| Fonction (`supabase.rpc`) | Rôle |
|---|---|
| `room_status({ p_at? })` | état de chaque salle : `class`, `dnd`, `occupied`, `shared`, `free` + nb de personnes, fin du cours, `free_until` |
| `free_rooms({ p_from, p_to })` | salles utilisables sur tout le créneau (+ personnes en mode ouvert) |
| `start_presence({ p_room_id, p_mode, p_ends_at, p_starts_at?, p_group_size?, p_note? })` | « j'y vais » maintenant, ou réservation plus tard dans la semaine avec `p_starts_at` (`open` / `dnd`) |
| `check_in({ p_presence_id })` | « on y est » |
| `leave_presence({ p_presence_id })` | « on part » (ou annulation si pas commencé) |
| `extend_presence({ p_presence_id, p_ends_at })` | prolonger sur place |
| `report_room({ p_room_id, p_kind, p_note? })` | `occupied` (gens sans l'appli) / `empty` (personne ici) |
| `teacher_status({ p_query?, p_names?, p_at? })` | profs dont le nom contient `p_query` (ou liste `p_names`) : `class`, `free` (jusqu'à `free_until`), `off` (pas de cours aujourd'hui) |
| `teacher_classes({ p_name, p_from, p_to })` | séances d'un prof sur une période, sans doublons entre groupes |
| `promo_modules({ p_promo_id })` | intitulés distincts des séances d'une promo et leur nombre, pour en déduire ses groupes |

Les profs viennent de `classes.teacher` (vue `class_teachers` : un nom par ligne,
sans « Autonomie … », « ABSENCE »…).

Temps réel : tables `presences` et `reports` publiées sur `supabase_realtime`.

### Écrans

| Écran | Route |
|---|---|
| Connexion, code (nom affiché « Prénom N. » tiré de l'e-mail, non modifiable) | (non connecté) |
| Salles libres, créneau, présence à valider, hors ligne | `/` |
| Fiche salle, J'y vais, signaler | `/salle/:id` |
| Ma présence, prolonger, on part | `/presence` |
| Profs : recherche, suivis, fiche | `/profs`, `/profs/:nom` |
| Emploi du temps : le sien, ou celui d'un autre groupe | `/edt`, `/edt?promo=…&td=…&tp=…` |
| Formation (BUT, promo, groupe), à la première connexion et depuis Moi | `/edt/formation` |
| Moi, réglages | `/moi` |
| Carte | `/carte` |

---

## Health check

`npm run health` vérifie que l'API répond et renvoie les données dont l'appli a besoin.
Le workflow `health.yml` le lance chaque matin de semaine et échoue (notification GitHub) en cas d'erreur.

| Vérification | Erreur si | Avertissement si |
|---|---|---|
| auth / rest | pas de HTTP 200 | réponse > 3 s |
| RLS visiteur | un visiteur non connecté lit des salles | |
| salles | moins de 40 salles actives | |
| scraping | aucun scraping réussi depuis 50 h | dernier scraping en erreur |
| cours à venir | aucun cours cette semaine et la suivante, en période de cours | idem pendant les vacances, ou un département vide |
| salles reconnues | | moins de 70 % des séances reliées à une salle connue |
| salles inconnues | | nouvelle salle vue dans Formadep, absente du catalogue |

### Vacances détectées automatiquement

Pendant les vacances, Formadep ne publie aucune séance : ce n'est pas une panne.
Le health check lit donc le [calendrier officiel des vacances scolaires](https://data.education.gouv.fr/explore/dataset/fr-en-calendrier-scolaire/)
(zone C, Créteil) : s'il reste au moins un jour de semaine hors vacances sur les deux semaines
regardées, il attend des cours, et zéro séance devient une **erreur**. Sinon, c'est un simple avertissement.

| Situation | « Aucune séance » donne |
|---|---|
| Période de cours (calendrier) | erreur |
| Vacances sur les deux semaines (calendrier) | avertissement |
| Calendrier injoignable | avertissement (jamais de fausse alerte) |
| `HEALTH_SCHOOL_PERIOD=true` / `false` | erreur / avertissement, quel que soit le calendrier |

La variable `HEALTH_SCHOOL_PERIOD` est donc facultative : elle ne sert qu'à forcer le résultat
quand le calendrier de l'IUT s'écarte de celui des écoles (fin des cours dès juin, semaine décalée).
Le rapport indique la raison retenue, par exemple `0 séances … · Vacances de Noël (calendrier zone C)`.

---

## Mise en production

Les valeurs viennent du Dashboard Supabase > Project Settings. Trois endroits :

| Où | Variables | Pour |
|---|---|---|
| `.env.prod` (copie de `.env.prod.example`, non versionné) | `SUPABASE_PROJECT_REF`, `SUPABASE_DB_PASSWORD`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | scripts `npm run prod:*` lancés depuis le PC |
| `web/.env.production.local` (copie de `web/.env.production.example`) ou l'hébergeur du front | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (clé publique uniquement), `VITE_VAPID_PUBLIC_KEY` | build de l'appli |
| Secrets des Edge Functions (`supabase secrets set --env-file …`) | `GITHUB_TOKEN` (jeton fin, droit *Actions : lecture et écriture* sur ce dépôt seulement), `GITHUB_REPO` (`propriétaire/dépôt`) ; `GITHUB_REF` si autre que `main` | bouton « Actualiser » de l'emploi du temps |
| GitHub > Settings > Secrets and variables > Actions (**repository** secrets et variables, pas d'environnement) | secrets `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `VAPID_PRIVATE_KEY` ; variables `SCHEDULED_JOBS=true`, `VAPID_PUBLIC_KEY`, `VAPID_SUBJECT` (et `HEALTH_SCHOOL_PERIOD` seulement pour forcer, voir [Health check](#health-check)) | scraping, notifications et health check planifiés |

1. Créer le projet (région européenne : Paris eu-west-3 ou Irlande eu-west-1), remplir `.env.prod`.
2. `npm run prod:seed` (migrations + bâtiments et salles). Ensuite, à chaque nouvelle migration : `npm run prod:push`.
   Fonction du bouton « Actualiser » : `supabase functions deploy refresh-week --project-ref <ref>`.
   Avec `SUPABASE_DB_POOLER_HOST` rempli (bouton « Connect » du Dashboard > Session pooler), ces scripts passent par l'URL de la base : pas besoin de `supabase login` ni de `prod:link`. Sans lui : `npm run prod:link` d'abord.
   La migration `20261129000000_api_grants.sql` accorde explicitement les droits aux rôles de l'API (la RLS reste la barrière).
   Ordre : Vercel déploie `main` dès la fusion. Une migration qui **ajoute** ce que le nouveau front lit (colonnes, fonctions)
   se pousse **avant** de fusionner : l'ancien front l'ignore, le nouveau la trouve déjà là.
3. Auth : activer le hook *Before User Created* → `public.hook_before_user_created` (Authentication > Hooks).
4. Mails : SMTP Resend, modèles « Confirm signup » et « Magic Link » avec le code `{{ .Token }}` (fichier `supabase/templates/code.html`), limite d'envoi. Pas à pas : [docs/mails.md](docs/mails.md).
5. `npm run prod:scrape` pour une première récupération des emplois du temps, puis `npm run prod:health`.
6. Héberger `web/dist` (build statique, ex. Vercel ou Netlify) avec `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`, et ajouter son URL dans Authentication > URL Configuration.
7. GitHub : secrets et variables ci-dessus pour activer le scraping et le health check planifiés.
8. Vérifier le domaine exact des adresses étudiantes et ajuster `allowed_email_domains`.

---

## Structure du dépôt

```
supabase/
├── migrations/        schéma, règles d'accès (RLS), fonctions métier
├── seed.sql           bâtiments et 52 salles du site de Vitry
├── tests/database/    tests pgTAP des règles (supabase test db)
├── templates/         modèle du mail à code
└── config.toml        config locale (hook d'inscription, ports 553xx)

scraper/               Formadep → Supabase (Node/TS), tests sur des pages Formadep réelles
checks/                tests E2E de l'API et health check (avec le calendrier des vacances)
web/                   appli React (PWA installable) : mobile + vue PC
├── src/screens/       un fichier par écran (Home, Room, Presence, Teachers, Edt, MapView, Map3D…)
├── src/components/    feuilles, dessin des plans (PlanArt), logo
├── src/lib/           client Supabase, heures de Paris, salles, profs, plans, emploi du temps (edt)
└── src/state/         auth, filtres, réglages, promos et groupes

docker/                images de l'appli (Caddy) et du scraper, lancées par compose.yaml
tools/                 scripts Docker et de prod, prototype Python d'origine
docs/                  analyse de Formadep, mails, maquettes, plans, captures
.github/workflows/     ci.yml (tests), scrape.yml (planifié), health.yml (chaque matin)
```

---

## Dépannage

**L'appli ne charge aucune salle ou refuse la connexion**
`web/.env.local` est absent ou incomplet : copier `web/.env.example` et y mettre
la clé *Publishable* de `supabase status`.

**Aucune salle n'a de cours**
Les emplois du temps n'ont pas encore été récupérés : lancer le scraper
(voir [Lancer le projet](#lancer-le-projet)). `SCRAPE_FROM` permet de rejouer une
semaine passée.

**Le code de connexion n'arrive pas**
En local, il n'est pas envoyé : il est dans Mailpit, http://127.0.0.1:55324.
En hébergé, vérifier le SMTP ([docs/mails.md](docs/mails.md)).

**Une adresse e-mail est refusée à la connexion**
Seuls les domaines de `allowed_email_domains` passent le hook d'inscription.

**Le health check échoue sur « cours à venir » alors qu'il n'y a pas cours**
Le calendrier des écoles ne colle pas toujours à celui de l'IUT (fin des cours en juin, par exemple).
Mettre la variable de dépôt `HEALTH_SCHOOL_PERIOD` à `false` le temps de l'écart, puis la supprimer.
Si au contraire les cours ont lieu et qu'il n'y a aucune séance, le scraping est cassé : voir le dernier
run du workflow *Scrape Formadep*.

**Les données d'un prof ou d'une salle ne correspondent pas à Formadep**
La base n'est à jour qu'au dernier scraping (toutes les heures en journée pour la semaine en cours,
3 fois par jour pour les semaines suivantes ; l'emploi du temps affiche « Mis à jour il y a … »). Relancer le workflow *Scrape
Formadep* depuis l'onglet Actions, ou `npm run prod:scrape`.

**Le temps réel ne répond plus après un `db:reset`**
Redémarrer la pile : `supabase stop` puis `supabase start`.

**Les changements n'apparaissent pas sur http://localhost:8080**
La version Docker est un build figé : relancer `npm run docker:up`, puis
recharger sans cache (Ctrl+Maj+R) pour remplacer le service worker.
